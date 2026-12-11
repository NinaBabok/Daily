import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest, describe, expect, it, afterEach } from '@jest/globals';
import { Alert } from 'react-native';

import type { DateOnly, Habit, HabitCompletion, HabitDraft } from '../domain/types';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import { router } from 'expo-router';
import HabitListScreen from './HabitListScreen';
import { formatDateOnly } from './DateSelectorStrip';

jest.mock('expo-sqlite', () => {
  const database = {};
  return { useSQLiteContext: jest.fn(() => database) };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/src/shared/hooks/useToday', () => ({ useToday: () => '2025-12-10' }));
jest.mock('uniwind', () => ({
  useCSSVariable: () => '#6C63FF',
  withUniwind: (component: unknown) => component,
}));

const today = '2025-12-10' as DateOnly;
const readHabit: Habit = {
  id: 1,
  title: 'Read',
  description: '',
  emoji: '📖',
  colorHex: '#6C63FF',
  timeOfDay: 'morning',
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
  timeOfDay: 'evening',
};
const anytimeHabit: Habit = {
  ...readHabit,
  id: 3,
  title: 'Stretch',
  emoji: '🧘',
  timeOfDay: 'anytime',
};

const createRepository = (initialHabits: readonly Habit[] = []) => {
  const habits = [...initialHabits];
  const completions: HabitCompletion[] = [];
  const repository = {
    listAll: jest.fn(async () => habits),
    listCompletions: jest.fn(async (habitId: number) =>
      completions.filter((item) => item.habitId === habitId),
    ),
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
    update: jest.fn(async (id: number, draft: HabitDraft, _effectiveFrom: DateOnly) => {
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
    }),
    delete: jest.fn(async (id: number, inactiveFrom: DateOnly) => {
      const index = habits.findIndex((habit) => habit.id === id);
      if (index >= 0) {
        habits[index] = { ...habits[index]!, inactiveFrom };
      }
    }),
    toggleCompletion: jest.fn(async (habitId: number, date: DateOnly, completedAt: number) => {
      const index = completions.findIndex((item) => item.habitId === habitId && item.date === date);
      if (index >= 0) {
        completions.splice(index, 1);
      } else {
        completions.push({ habitId, date, completedAt });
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
  jest.restoreAllMocks();
});

describe('HabitListScreen', () => {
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

  it('starts a new habit on the selected calendar date, not on earlier dates', async () => {
    const { getByLabelText, getByRole, getByTestId, queryByTestId, repository } = await mountScreen([
      readHabit,
    ]);

    await waitFor(() => expect(getByLabelText('Complete Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Previous day'));
    await fireEvent.press(getByLabelText('Create a habit'));
    await fireEvent.changeText(getByLabelText('Habit name'), 'Journal');
    await fireEvent.press(getByRole('button', { name: 'Save habit' }));

    await waitFor(() =>
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Journal' }),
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

  it('opens edit from the habit action menu', async () => {
    const { getByLabelText, getByText, queryByTestId } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    expect(queryByTestId('habit-edit-1')).toBeNull();
    await fireEvent.press(getByLabelText('More options for Read'));
    await fireEvent.press(getByLabelText('Edit Read'));

    expect(getByText('Edit habit')).toBeTruthy();
  });

  it('saves a frequency change from the selected calendar date onward', async () => {
    const { getByLabelText, getByRole, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Previous day'));
    await fireEvent.press(getByLabelText('More options for Read'));
    await fireEvent.press(getByLabelText('Edit Read'));
    await fireEvent.press(getByLabelText('Choose Tuesday'));
    await fireEvent.press(getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(repository.update).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ scheduledDays: [0, 1, 3, 4, 5, 6] }),
        '2025-12-09' as DateOnly,
      ),
    );
  });

  it('shows a delete confirmation and removes the habit after confirming', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByLabelText, getByTestId, queryByTestId, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('More options for Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('More options for Read'));
    await fireEvent.press(getByLabelText('Delete Read'));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0]?.[0]).toBe('Delete habit?');
    expect(alertSpy.mock.calls[0]?.[1]).toBe(
      '“Read” will be removed starting December 10, 2025. Earlier history will be kept.',
    );
    const buttons = alertSpy.mock.calls[0]?.[2] ?? [];
    expect(buttons.map(({ text }) => text)).toEqual(['Cancel', 'Delete']);
    expect(buttons[0]?.style).toBe('cancel');
    expect(buttons[1]?.style).toBe('destructive');

    buttons.find(({ text }) => text === 'Delete')?.onPress?.();

    await waitFor(() => {
      expect(repository.delete).toHaveBeenCalledWith(1, today);
      expect(queryByTestId('habit-title-1')).toBeNull();
    });
    await fireEvent.press(getByLabelText('Previous day'));
    expect(getByTestId('habit-title-1').props.children).toBe('Read');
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
