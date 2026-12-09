import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { jest, describe, expect, it, afterEach } from '@jest/globals';
import { Alert } from 'react-native';

import type { DateOnly, Habit, HabitCompletion, HabitDraft } from '../domain/types';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import { router } from 'expo-router';
import HabitListScreen from './HabitListScreen';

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
  frequency: 'daily',
  createdAt: 1,
  archivedAt: null,
};
const walkHabit: Habit = {
  ...readHabit,
  id: 2,
  title: 'Walk',
  emoji: '🏃',
  timeOfDay: 'evening',
};

const createRepository = (initialHabits: readonly Habit[] = []) => {
  const habits = [...initialHabits];
  const completions: HabitCompletion[] = [];
  const repository = {
    listActive: jest.fn(async () => habits),
    listCompletions: jest.fn(async (habitId: number) =>
      completions.filter((item) => item.habitId === habitId),
    ),
    create: jest.fn(async (draft: HabitDraft) => {
      const created: Habit = { ...readHabit, ...draft, id: habits.length + 1 };
      habits.push(created);
      return created;
    }),
    update: jest.fn(async (id: number, draft: HabitDraft) => {
      const updated = { ...readHabit, ...draft, id };
      const index = habits.findIndex((habit) => habit.id === id);
      if (index >= 0) {
        habits[index] = updated;
      }
      return updated;
    }),
    delete: jest.fn(async (id: number) => {
      const index = habits.findIndex((habit) => habit.id === id);
      if (index >= 0) {
        habits.splice(index, 1);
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

    await waitFor(() => expect(getByRole('alert').props.children).toBe(
      'Your habits could not be loaded. Restart the app and try again.',
    ));
    await fireEvent.press(getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(getByText('Start small, grow daily.')).toBeTruthy());
    expect(getByTestId('add-habit-button').props.accessibilityState.disabled).toBe(false);
    expect(repository.listActive).toHaveBeenCalledTimes(1);
  });

  it('shows the empty state and opens the create form', async () => {
    const { getByText, getByLabelText } = await mountScreen();

    await waitFor(() => expect(getByText('Start small, grow daily.')).toBeTruthy());
    await fireEvent.press(getByText('Create your first habit'));

    expect(getByLabelText('Habit name')).toBeTruthy();
  }, 20000);

  it('filters habits by time of day', async () => {
    const { getByLabelText, getByRole, queryByLabelText } = await mountScreen([readHabit, walkHabit]);

    await waitFor(() => expect(getByLabelText('Edit Read')).toBeTruthy());
    expect(getByLabelText('Edit Walk')).toBeTruthy();

    await fireEvent.press(getByRole('button', { name: 'Morning' }));

    expect(getByLabelText('Edit Read')).toBeTruthy();
    expect(queryByLabelText('Edit Walk')).toBeNull();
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

  it('reflects completion state for the selected past date', async () => {
    const { getByLabelText, getByRole, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('Complete Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Previous day'));
    await fireEvent.press(getByLabelText('Complete Read'));

    await waitFor(() => expect(getByLabelText('Mark Read').props.accessibilityState.checked).toBe(true));
    expect(repository.toggleCompletion).toHaveBeenCalledWith(1, '2025-12-09' as DateOnly, expect.any(Number));
    expect(getByRole('button', { name: 'Back to today' })).toBeTruthy();
  });

  it('shows a delete confirmation and removes the habit after confirming', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByLabelText, queryByTestId, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('Delete Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Delete Read'));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0]?.[0]).toBe('Delete habit?');
    expect(alertSpy.mock.calls[0]?.[1]).toBe(
      '“Read” and its completion history will be permanently deleted.',
    );
    const buttons = alertSpy.mock.calls[0]?.[2] ?? [];
    expect(buttons.map(({ text }) => text)).toEqual(['Cancel', 'Delete']);
    expect(buttons[0]?.style).toBe('cancel');
    expect(buttons[1]?.style).toBe('destructive');

    buttons.find(({ text }) => text === 'Delete')?.onPress?.();

    await waitFor(() => {
      expect(repository.delete).toHaveBeenCalledWith(1);
      expect(queryByTestId('habit-title-1')).toBeNull();
    });
  });

  it('keeps the habit when delete confirmation is canceled', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByLabelText, getByTestId, repository } = await mountScreen([readHabit]);

    await waitFor(() => expect(getByLabelText('Delete Read')).toBeTruthy());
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

    await waitFor(() => expect(getByLabelText('Delete Read')).toBeTruthy());
    await fireEvent.press(getByLabelText('Delete Read'));
    alertSpy.mock.calls[0]?.[2]?.find(({ text }) => text === 'Delete')?.onPress?.();

    expect(getByTestId('habit-title-1')).toBeTruthy();
    await waitFor(() => {
      expect(getByRole('alert').props.children).toBe('Could not delete this habit. Please try again.');
    });
  });
});
