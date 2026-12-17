import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { ComponentType } from 'react';
import { router } from 'expo-router';

import type { DateOnly, Habit, HabitCompletion, HabitDraft } from '../domain/types';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import HabitDetailsScreen from './HabitDetailsScreen';

jest.mock('expo-sqlite', () => {
  const database = {};
  return { useSQLiteContext: jest.fn(() => database) };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ habitId: '4' }),
}));
jest.mock('@/src/shared/hooks/useToday', () => ({ useToday: () => '2026-12-07' }));
jest.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('@/src/features/reminders/application/reconcileHabitReminders', () => ({
  reconcileHabitReminders: jest.fn(),
}));
jest.mock('@/src/features/reminders/data/AndroidReminderScheduler', () => ({
  androidReminderScheduler: { requestPermission: jest.fn() },
}));
jest.mock('@/src/shared/time/systemClock', () => ({ currentTimestamp: () => 42 }));
jest.mock('uniwind', () => ({
  useCSSVariable: () => '#6C63FF',
  withUniwind: (component: ComponentType) => component,
}));

const habit: Habit = {
  id: 4,
  title: 'Read every day',
  description: 'Read ten pages before bed.',
  emoji: '📖',
  colorHex: '#6C63FF',
  timesOfDay: ['evening'],
  reminderTime: null,
  schedulePeriods: [{ effectiveFrom: '2026-12-01' as DateOnly, scheduledDays: [0, 1, 2, 3, 4, 5, 6] }],
  startsOn: '2026-12-01' as DateOnly,
  inactiveFrom: null,
  createdAt: 1,
};

const completions: readonly HabitCompletion[] = [
  { habitId: 4, date: '2026-12-06' as DateOnly, completedAt: 10 },
  { habitId: 4, date: '2026-12-07' as DateOnly, completedAt: 20 },
];

const mountDetails = async (activeHabits: readonly Habit[] = [habit]) => {
  const repository = {
    listAll: jest.fn(async () => activeHabits),
    listCompletions: jest.fn(async () => completions),
    update: jest.fn(async (_id: number, draft: HabitDraft, effectiveFrom: DateOnly) => ({
      ...habit,
      ...draft,
      schedulePeriods: [{ effectiveFrom, scheduledDays: draft.scheduledDays }],
    })),
  };
  jest
    .spyOn(SQLiteHabitRepository, 'create')
    .mockResolvedValue(repository as unknown as SQLiteHabitRepository);
  return { ...(await render(<HabitDetailsScreen />)), repository };
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe('HabitDetailsScreen', () => {
  it('shows habit details, streak summaries, and recent completion history', async () => {
    const { getByText, getByTestId, queryByTestId, queryByText } = await mountDetails();

    await waitFor(() => expect(getByText('Read every day')).toBeTruthy());

    expect(getByText('Read ten pages before bed.')).toBeTruthy();
    expect(getByTestId('habit-detail-current-streak').props.children).toBe('2');
    expect(getByTestId('habit-detail-best-streak').props.children).toBe('2');
    expect(queryByText(/check-ins?/)).toBeNull();
    expect(getByTestId('completion-2026-12-07')).toBeTruthy();
    expect(getByTestId('completion-2026-12-06')).toBeTruthy();
    expect(queryByTestId('habit-detail-reminder')).toBeNull();
  });

  it('shows the configured reminder time only when one is enabled', async () => {
    const timedHabit = { ...habit, reminderTime: { hour: 9, minute: 15 } };
    const { getByTestId } = await mountDetails([timedHabit]);

    await waitFor(() => expect(getByTestId('habit-detail-reminder')).toBeTruthy());
    expect(getByTestId('habit-detail-reminder').props.children).toBe('Reminder · 09:15');
  });

  it('shows a not-found state for a deleted or archived habit', async () => {
    const { getByText } = await mountDetails([]);

    await waitFor(() => expect(getByText('Habit not found')).toBeTruthy());
  });

  it('opens the habit editor and saves changes effective from today', async () => {
    const { getByLabelText, getByRole, getByText, getByTestId, repository } = await mountDetails();

    await waitFor(() => expect(getByLabelText('Edit Read every day')).toBeTruthy());
    await fireEvent.press(getByTestId('habit-details-edit'));

    expect(getByText('Edit habit')).toBeTruthy();
    const nameInput = getByLabelText('Habit name');
    expect(nameInput.props.value).toBe('Read every day');
    await fireEvent.changeText(nameInput, 'Read more');
    await fireEvent.press(getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(repository.update).toHaveBeenCalledWith(
        4,
        expect.objectContaining({ title: 'Read more' }),
        '2026-12-07' as DateOnly,
      ),
    );
    await waitFor(() => expect(getByText('Read more')).toBeTruthy());
  });

  it('does not offer editing for an inactive habit', async () => {
    const inactiveHabit = { ...habit, inactiveFrom: '2026-12-07' as DateOnly };
    const { queryByTestId } = await mountDetails([inactiveHabit]);

    await waitFor(() => expect(queryByTestId('habit-details-edit')).toBeNull());
  });

  it('returns to the previous screen using the accessible back action', async () => {
    const { getByLabelText, getByTestId, queryByText } = await mountDetails();

    await waitFor(() => expect(getByLabelText('Back')).toBeTruthy());
    expect(queryByText('Back')).toBeNull();
    expect(getByTestId('habit-details-safe-area').props.edges.top).toBe('additive');
    const backButton = getByTestId('habit-details-back');
    expect(backButton.props.accessibilityRole).toBe('button');
    expect(backButton.props.hitSlop).toBe(8);
    await fireEvent.press(backButton);

    expect(router.back).toHaveBeenCalledTimes(1);
  });
});
