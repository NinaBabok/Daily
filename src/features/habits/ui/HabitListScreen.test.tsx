import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest, describe, expect, it, afterEach } from '@jest/globals';
import { Alert, Platform } from 'react-native';

import type { DateOnly, Habit, HabitDraft, HabitProgress } from '../domain/types';
import { getDailyTarget } from '../domain/rules';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import { androidReminderScheduler } from '@/src/features/reminders/data/AndroidReminderScheduler';
import { router, useLocalSearchParams } from 'expo-router';
import HabitListScreen from './HabitListScreen';
import { formatDateOnly } from './DateSelectorStrip';

let mockIsFocused = true;

jest.mock('expo-sqlite', () => {
  const database = {};
  return { useSQLiteContext: jest.fn(() => database) };
});
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: jest.fn(), setParams: jest.fn() },
  useIsFocused: () => mockIsFocused,
  useLocalSearchParams: jest.fn(() => ({})),
}));
jest.mock('@/src/shared/hooks/useToday', () => ({ useToday: () => '2025-12-10' }));
jest.mock('@/src/features/reminders/data/AndroidReminderScheduler', () => ({
  androidReminderScheduler: { requestPermission: jest.fn(), reconcileHabitReminders: jest.fn() },
}));
jest.mock('uniwind', () => ({
  useCSSVariable: () => '#6C63FF',
  withUniwind: (component: unknown) => component,
}));

const today = '2025-12-10' as DateOnly;
const originalPlatform = Platform.OS;
const readHabit: Habit = {
  id: 1,
  title: 'Read',
  description: '',
  emoji: '📖',
  colorHex: '#6C63FF',
  timesOfDay: ['morning'],
  reminderTime: null,
  schedulePeriods: [{ effectiveFrom: '2025-12-01' as DateOnly, scheduledDays: [0, 1, 2, 3, 4, 5, 6] }],
  startsOn: '2025-12-01' as DateOnly,
  inactiveFrom: null,
  createdAt: 1,
};
const walkHabit: Habit = {
  ...readHabit,
  id: 2,
  title: 'Walk',
  emoji: '🏃',
  timesOfDay: ['evening'],
};
const anytimeHabit: Habit = {
  ...readHabit,
  id: 3,
  title: 'Stretch',
  emoji: '🧘',
  timesOfDay: [],
};

const createRepository = (initialHabits: readonly Habit[] = []) => {
  const habits = [...initialHabits];
  const completions: HabitProgress[] = [];
  const repository = {
    listAll: jest.fn(async () => habits),
    listCompletions: jest.fn(async (habitId: number) =>
      completions.filter((item) => item.habitId === habitId && item.quantity >= item.target),
    ),
    listProgress: jest.fn(async (habitId: number) => completions.filter((item) => item.habitId === habitId)),
    create: jest.fn(async (draft: HabitDraft, _createdAt: number, startsOn: DateOnly) => {
      const created: Habit = {
        ...readHabit,
        ...draft,
        id: habits.length + 1,
        startsOn,
        schedulePeriods: [{ effectiveFrom: startsOn, scheduledDays: draft.scheduledDays }],
        inactiveFrom: null,
      };
      habits.push(created);
      return created;
    }),
    update: jest.fn(
      async (id: number, draft: HabitDraft, _effectiveFrom: DateOnly, _targetEffectiveFrom?: DateOnly) => {
        const index = habits.findIndex((habit) => habit.id === id);
        const { scheduledDays, ...habitDraft } = draft;
        const updated = {
          ...(habits[index] ?? readHabit),
          ...habitDraft,
          id,
          schedulePeriods: [
            ...(habits[index] ?? readHabit).schedulePeriods,
            { effectiveFrom: _effectiveFrom, scheduledDays },
          ],
        };
        if (index >= 0) {
          habits[index] = updated;
        }
        return updated;
      },
    ),
    delete: jest.fn(async (id: number) => {
      const index = habits.findIndex((habit) => habit.id === id);
      if (index >= 0) {
        habits.splice(index, 1);
      }
      for (let completionIndex = completions.length - 1; completionIndex >= 0; completionIndex -= 1) {
        if (completions[completionIndex]?.habitId === id) {
          completions.splice(completionIndex, 1);
        }
      }
    }),
    toggleCompletion: jest.fn(async (habitId: number, date: DateOnly, completedAt: number) => {
      const index = completions.findIndex((item) => item.habitId === habitId && item.date === date);
      if (index >= 0) {
        completions.splice(index, 1);
      } else {
        completions.push({ habitId, date, completedAt, quantity: 1, target: 1 });
      }
    }),
    adjustProgress: jest.fn(async (habitId: number, date: DateOnly, delta: -1 | 1, completedAt: number) => {
      const habit = habits.find((item) => item.id === habitId);
      if (!habit) {
        throw new Error('Missing test habit.');
      }
      const index = completions.findIndex((item) => item.habitId === habitId && item.date === date);
      const quantity = (completions[index]?.quantity ?? 0) + delta;
      if (index >= 0) {
        completions.splice(index, 1);
      }
      if (quantity > 0) {
        completions.push({ habitId, date, completedAt, quantity, target: getDailyTarget(habit, date) });
      }
    }),
  };
  return repository;
};

const mountScreen = async (habits: readonly Habit[] = []) => {
  const repository = createRepository(habits);
  jest
    .spyOn(SQLiteHabitRepository, 'create')
    .mockResolvedValue(repository as unknown as SQLiteHabitRepository);
  const result = await render(<HabitListScreen />);
  return { ...result, repository };
};

afterEach(() => {
  mockIsFocused = true;
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
});

describe('HabitListScreen', () => {
  it('counts a past day only after reaching its target and lets the user undo an entry', async () => {
    const water = {
      ...readHabit,
      title: 'Drink water',
      targetPeriods: [{ effectiveFrom: readHabit.startsOn, target: 2 }],
    };
    const { getByLabelText, getByRole, getByTestId } = await mountScreen([water]);
    const marker = () => getByTestId('calendar-marker-2025-12-09');
    await fireEvent.press(getByLabelText('Previous day'));
    expect(getByLabelText('0 of 2 logged')).toBeTruthy();
    const add = () => fireEvent.press(getByRole('button', { name: 'Add one to Drink water' }));
    await add();
    expect(getByLabelText('1 of 2 logged')).toBeTruthy();
    expect(marker().props.children).toBeUndefined();

    await add();
    expect(getByLabelText('2 of 2 logged')).toBeTruthy();
    expect(marker().props.children).toBe('✓');
    expect(getByRole('button', { name: 'Add one to Drink water' }).props.accessibilityState.disabled).toBe(
      true,
    );
    await fireEvent.press(getByRole('button', { name: 'Remove one from Drink water' }));
    expect(getByLabelText('1 of 2 logged')).toBeTruthy();
    expect(marker().props.children).toBeUndefined();

    await fireEvent.press(getByLabelText('Next day'));
    await fireEvent.press(getByLabelText('Next day'));
    expect(getByRole('button', { name: 'Add one to Drink water' }).props.accessibilityState.disabled).toBe(
      true,
    );
  });

  it('shows a loading state while the repository is initializing', async () => {
    jest.spyOn(SQLiteHabitRepository, 'create').mockReturnValue(new Promise(() => {}));
    const { getByText } = await render(<HabitListScreen />);

    expect(getByText('Loading your habits…')).toBeTruthy();
  });

  it('shows a recoverable error when initial habit loading fails', async () => {
    jest.spyOn(SQLiteHabitRepository, 'create').mockRejectedValue(new Error('database unavailable'));
    const { getByRole, getByTestId, queryByText } = await render(<HabitListScreen />);

    await waitFor(() => {
      expect(getByRole('alert').props.children).toBe(
        'Your habits could not be loaded. Restart the app and try again.',
      );
    });
    expect(getByTestId('add-habit-button').props.accessibilityState.disabled).toBe(true);
    expect(queryByText('Create your first habit')).toBeNull();
  });

  it('retries a failed load before exposing the empty state and create action', async () => {
    const repository = createRepository();
    jest
      .spyOn(SQLiteHabitRepository, 'create')
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValueOnce(repository as unknown as SQLiteHabitRepository);
    const { getByRole, getByTestId, getByText } = await render(<HabitListScreen />);

    await waitFor(() =>
      expect(getByRole('alert').props.children).toBe(
        'Your habits could not be loaded. Restart the app and try again.',
      ),
    );
    await fireEvent.press(getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(getByText('No habits for today.')).toBeTruthy());
    expect(getByTestId('add-habit-button').props.accessibilityState.disabled).toBe(false);
    expect(repository.listAll).toHaveBeenCalledTimes(1);
  });

  it('shows an empty-today message and creates a habit from its call to action', async () => {
    const { getByText, getByLabelText, queryByText } = await mountScreen();

    await waitFor(() => expect(getByText('No habits for today.')).toBeTruthy());
    expect(queryByText('YOUR DAILY HABITS')).toBeNull();
    expect(queryByText('Show all habits')).toBeNull();
    await fireEvent.press(getByText('Create a habit'));

    expect(getByLabelText('Habit name')).toBeTruthy();
  }, 20000);

  it('offers Show all only when a time filter hides existing habits', async () => {
    const { getByRole, getByText, queryByText, getByLabelText } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    await fireEvent.press(getByRole('button', { name: 'Afternoon' }));

    expect(getByText('Nothing in this filter yet.')).toBeTruthy();
    expect(getByText('Show all habits')).toBeTruthy();
    expect(queryByText('Create a habit')).toBeNull();

    await fireEvent.press(getByText('Show all habits'));
    expect(getByLabelText('More options for Read')).toBeTruthy();
  });

  it('creates one habit for Morning and Evening and shares its completion between both filters', async () => {
    const { getByLabelText, getByRole, getByTestId, findByLabelText, queryByTestId, repository } =
      await mountScreen();

    await fireEvent.press(getByTestId('add-habit-button'));
    await fireEvent.changeText(getByLabelText('Habit name'), 'Brush teeth');
    const morning = () => getByRole('checkbox', { name: 'Choose Morning time' });
    const evening = () => getByRole('checkbox', { name: 'Choose Evening time' });
    await fireEvent.press(morning());
    await fireEvent.press(evening());
    expect(morning().props.accessibilityState.checked).toBe(true);
    expect(evening().props.accessibilityState.checked).toBe(true);
    await fireEvent.press(getByRole('button', { name: 'Save habit' }));
    await findByLabelText('Complete Brush teeth');

    await fireEvent.press(getByRole('button', { name: 'Morning' }));
    await fireEvent.press(getByLabelText('Complete Brush teeth'));
    await fireEvent.press(getByRole('button', { name: 'Evening' }));
    expect(getByRole('checkbox').props.accessibilityState.checked).toBe(true);
    await fireEvent.press(getByRole('button', { name: 'Afternoon' }));
    expect(queryByTestId('habit-title-1')).toBeNull();
    expect(repository.create).toHaveBeenCalledTimes(1);
  });

  it('starts a new habit on the selected calendar date, not on earlier dates', async () => {
    const { getByLabelText, getByRole, getByTestId, queryByTestId, repository } = await mountScreen([
      readHabit,
    ]);

    await waitFor(() => expect(getByLabelText('Complete Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Previous day'));
    await fireEvent.press(getByLabelText('Create a habit'));
    await fireEvent.changeText(getByLabelText('Habit name'), 'Journal');
    await fireEvent.press(getByRole('button', { name: 'Increase daily target' }));
    await fireEvent.press(getByRole('button', { name: 'Save habit' }));

    await waitFor(() =>
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Journal', dailyTarget: 2 }),
        expect.any(Number),
        '2025-12-09' as DateOnly,
      ),
    );
    expect(getByTestId('habit-title-2').props.children).toBe('Journal');

    await fireEvent.press(getByLabelText('Previous day'));
    expect(queryByTestId('habit-title-2')).toBeNull();
    await fireEvent.press(getByLabelText('Next day'));
    expect(getByTestId('habit-title-2').props.children).toBe('Journal');
  });

  it('filters habits by time of day without an anytime filter', async () => {
    const { getByLabelText, getByRole, queryByLabelText } = await mountScreen([
      readHabit,
      walkHabit,
      anytimeHabit,
    ]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    expect(getByLabelText('More options for Walk')).toBeTruthy();
    expect(getByLabelText('More options for Stretch')).toBeTruthy();
    expect(queryByLabelText('Anytime')).toBeNull();

    await fireEvent.press(getByRole('button', { name: 'Morning' }));

    expect(getByLabelText('More options for Read')).toBeTruthy();
    expect(getByLabelText('More options for Stretch')).toBeTruthy();
    expect(queryByLabelText('More options for Walk')).toBeNull();

    await fireEvent.press(getByRole('button', { name: 'Evening' }));
    expect(getByLabelText('More options for Walk')).toBeTruthy();
    expect(getByLabelText('More options for Stretch')).toBeTruthy();
    expect(queryByLabelText('More options for Read')).toBeNull();
  });

  it('shows a reminder time in the habit metadata only when configured', async () => {
    const timedHabit = { ...readHabit, reminderTime: { hour: 9, minute: 30 } };
    const { getByLabelText, getByTestId } = await mountScreen([timedHabit, walkHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());

    expect(getByTestId('habit-reminder-time-1').props.children).toBe('09:30');
  });

  it('shows the last saved reminder when returning to Today after editing it elsewhere', async () => {
    const timedHabit = { ...readHabit, reminderTime: { hour: 9, minute: 30 } };
    const { getByTestId, queryByTestId, repository, rerender } = await mountScreen([timedHabit]);
    expect(getByTestId('habit-reminder-time-1').props.children).toBe('09:30');

    const returnToTodayWith = async (habit: Habit) => {
      mockIsFocused = false;
      await rerender(<HabitListScreen />);
      repository.listAll.mockResolvedValue([habit]);
      mockIsFocused = true;
      await rerender(<HabitListScreen />);
    };

    await returnToTodayWith({ ...timedHabit, reminderTime: { hour: 17, minute: 45 } });
    expect(getByTestId('habit-reminder-time-1').props.children).toBe('17:45');

    await returnToTodayWith(readHabit);
    expect(queryByTestId('habit-reminder-time-1')).toBeNull();
  });

  it('saves the habit without a reminder when notification permission is denied', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const permissionRequest = jest
      .spyOn(androidReminderScheduler, 'requestPermission')
      .mockResolvedValue(false);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByLabelText, getByRole, getByTestId, repository } = await mountScreen();

    await waitFor(() => expect(getByLabelText('Create a habit')).toBeTruthy());
    await fireEvent.press(getByLabelText('Create a habit'));
    await fireEvent.changeText(getByLabelText('Habit name'), 'Meditate');
    await fireEvent(getByTestId('habit-reminder-switch'), 'valueChange', true);
    await fireEvent.press(getByRole('button', { name: 'Save habit' }));

    await waitFor(() =>
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Meditate', reminderTime: null }),
        expect.any(Number),
        today,
      ),
    );
    expect(permissionRequest).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      'Notifications are off',
      'Your habit is saved, but notifications are disabled. You can enable them in your device settings.',
    );
  });

  it('opens the selected habit details route from its card', async () => {
    const { getByLabelText } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('View details for Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('View details for Read'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/habits/[habitId]',
      params: { habitId: '1' },
    });
  });

  it('toggles completion and exposes the updated checkbox state', async () => {
    const { getByLabelText, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('Complete Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Complete Read'));

    await waitFor(() => expect(getByLabelText('Mark Read').props.accessibilityState.checked).toBe(true));
    expect(repository.toggleCompletion).toHaveBeenCalledWith(1, today, expect.any(Number));

    await fireEvent.press(getByLabelText('Mark Read'));
    await waitFor(() => expect(getByLabelText('Complete Read').props.accessibilityState.checked).toBe(false));
  });

  it('updates the calendar marker when all scheduled habits for a date are completed', async () => {
    const { getByLabelText, queryByText, repository } = await mountScreen([readHabit]);
    const todayLabel = formatDateOnly(today, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });

    await waitFor(() =>
      expect(getByLabelText(`Select ${todayLabel}`).props.accessibilityHint).toBe(
        'Scheduled habits still to complete',
      ),
    );
    expect(queryByText('1 of 1 habit completed')).toBeNull();
    await fireEvent.press(getByLabelText('Complete Read'));

    await waitFor(() =>
      expect(getByLabelText(`Select ${todayLabel}`).props.accessibilityHint).toBe(
        'All scheduled habits complete',
      ),
    );
    expect(repository.toggleCompletion).toHaveBeenCalledWith(1, today, expect.any(Number));
  });

  it('reflects completion state for the selected past date', async () => {
    const { getByLabelText, getByRole, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('Complete Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Previous day'));
    await fireEvent.press(getByLabelText('Complete Read'));

    await waitFor(() => expect(getByLabelText('Mark Read').props.accessibilityState.checked).toBe(true));
    expect(repository.toggleCompletion).toHaveBeenCalledWith(1, '2025-12-09' as DateOnly, expect.any(Number));
    expect(getByRole('button', { name: 'Back to today' })).toBeTruthy();
  });

  it('lets the user view future dates without completing habits on them', async () => {
    const { getByLabelText, getByRole, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('Complete Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Next day'));

    const completion = getByLabelText('Complete Read');
    expect(getByRole('button', { name: 'Back to today' })).toBeTruthy();
    expect(completion.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(completion);

    expect(repository.toggleCompletion).not.toHaveBeenCalled();
    await fireEvent.press(getByRole('button', { name: 'Back to today' }));
    expect(getByLabelText('Complete Read').props.accessibilityState.disabled).toBe(false);
  });

  it('returns to today when a general reminder is opened from a different date', async () => {
    const params = jest.mocked(useLocalSearchParams).mockReturnValue({});
    try {
      const { getByLabelText, queryByRole, rerender } = await mountScreen([readHabit]);
      await fireEvent.press(getByLabelText('Next day'));
      expect(getByLabelText('Complete Read').props.accessibilityState.disabled).toBe(true);

      params.mockReturnValue({ todayReminder: 'reminder:100' });
      await rerender(<HabitListScreen />);
      expect(queryByRole('button', { name: 'Back to today' })).toBeNull();
      expect(getByLabelText('Complete Read').props.accessibilityState.disabled).toBe(false);
    } finally {
      params.mockReturnValue({});
    }
  });

  it('does not show a weekday habit on weekends', async () => {
    const weekdayHabit: Habit = {
      ...readHabit,
      schedulePeriods: [{ effectiveFrom: '2025-12-01' as DateOnly, scheduledDays: [1, 2, 3, 4, 5] as const }],
    };
    const { getByLabelText, getByTestId, queryByTestId } = await mountScreen([weekdayHabit]);

    await waitFor(() => expect(getByTestId('habit-title-1')).toBeTruthy());
    for (let day = 0; day < 3; day += 1) {
      await fireEvent.press(getByLabelText('Next day'));
    }

    await waitFor(() => expect(queryByTestId('habit-title-1')).toBeNull());
    await fireEvent.press(getByLabelText('Previous day'));
    await waitFor(() => expect(getByTestId('habit-title-1')).toBeTruthy());
  });

  it('does not show a weekend-only habit during the week', async () => {
    const weekendHabit: Habit = {
      ...readHabit,
      schedulePeriods: [{ effectiveFrom: '2025-12-01' as DateOnly, scheduledDays: [0, 6] as const }],
    };
    const { getByLabelText, getByTestId, queryByTestId } = await mountScreen([weekendHabit]);

    await waitFor(() => expect(queryByTestId('habit-title-1')).toBeNull());
    await fireEvent.press(getByLabelText('Next day'));
    await fireEvent.press(getByLabelText('Next day'));
    expect(queryByTestId('habit-title-1')).toBeNull();

    await fireEvent.press(getByLabelText('Next day'));
    await waitFor(() => expect(getByTestId('habit-title-1')).toBeTruthy());
    await fireEvent.press(getByLabelText('Next day'));
    await waitFor(() => expect(getByTestId('habit-title-1')).toBeTruthy());
    await fireEvent.press(getByLabelText('Next day'));
    await waitFor(() => expect(queryByTestId('habit-title-1')).toBeNull());
  });

  it('opens edit from the habit action menu', async () => {
    const { getByLabelText, getByText, queryByTestId } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    expect(queryByTestId('habit-edit-1')).toBeNull();
    await fireEvent.press(getByLabelText('More options for Read'));
    await fireEvent.press(getByLabelText('Edit Read'));

    expect(getByText('Edit habit')).toBeTruthy();
  });

  it('saves frequency from the selected date and a new target from today', async () => {
    const { getByLabelText, getByRole, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Previous day'));
    await fireEvent.press(getByLabelText('More options for Read'));
    await fireEvent.press(getByLabelText('Edit Read'));
    await fireEvent.press(getByLabelText('Choose Tuesday'));
    const decrease = () => getByRole('button', { name: 'Decrease daily target' });
    const increase = () => getByRole('button', { name: 'Increase daily target' });
    expect(decrease().props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(getByLabelText('Daily target'), '49');
    await fireEvent.press(increase());
    expect(getByLabelText('Daily target').props.value).toBe('50');
    expect(increase().props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(getByLabelText('Daily target'), '51');
    await fireEvent.press(getByRole('button', { name: 'Save changes' }));
    expect(getByRole('alert').props.children).toBe('Enter a whole number from 1 to 50.');
    expect(repository.update).not.toHaveBeenCalled();
    await fireEvent.changeText(getByLabelText('Daily target'), '8');
    await fireEvent.press(decrease());
    expect(getByLabelText('Daily target').props.value).toBe('7');
    await fireEvent.press(increase());
    await fireEvent.press(getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(repository.update).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ scheduledDays: [0, 1, 3, 4, 5, 6], dailyTarget: 8 }),
        '2025-12-09' as DateOnly,
        today,
      ),
    );
  });

  it('shows a delete confirmation and removes the habit after confirming', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByLabelText, queryByTestId, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('More options for Read'));
    await fireEvent.press(getByLabelText('Delete Read'));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0]?.[0]).toBe('Delete habit?');
    expect(alertSpy.mock.calls[0]?.[1]).toBe('“Read” and all its history will be permanently deleted.');
    const buttons = alertSpy.mock.calls[0]?.[2] ?? [];
    expect(buttons.map(({ text }) => text)).toEqual(['Cancel', 'Delete']);
    expect(buttons[0]?.style).toBe('cancel');
    expect(buttons[1]?.style).toBe('destructive');

    buttons.find(({ text }) => text === 'Delete')?.onPress?.();

    await waitFor(() => {
      expect(repository.delete).toHaveBeenCalledWith(1);
      expect(queryByTestId('habit-title-1')).toBeNull();
    });
    await fireEvent.press(getByLabelText('Previous day'));
    expect(queryByTestId('habit-title-1')).toBeNull();
  });

  it('keeps the habit when delete confirmation is canceled', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByLabelText, getByTestId, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('More options for Read'));
    await fireEvent.press(getByLabelText('Delete Read'));

    const buttons = alertSpy.mock.calls[0]?.[2] ?? [];
    buttons.find(({ text }) => text === 'Cancel')?.onPress?.();

    expect(getByTestId('habit-title-1')).toBeTruthy();
    expect(repository.delete).not.toHaveBeenCalled();
  });

  it('shows a recoverable error when deleting a habit fails', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByLabelText, getByTestId, getByRole, repository } = await mountScreen([readHabit]);
    repository.delete.mockRejectedValueOnce(new Error('delete failed'));

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('More options for Read'));
    await fireEvent.press(getByLabelText('Delete Read'));
    alertSpy.mock.calls[0]?.[2]?.find(({ text }) => text === 'Delete')?.onPress?.();

    expect(getByTestId('habit-title-1')).toBeTruthy();
    await waitFor(() => {
      expect(getByRole('alert').props.children).toBe('Could not delete this habit. Please try again.');
    });
  });
});
