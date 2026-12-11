import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { router } from 'expo-router';

import type { DateOnly, Habit, HabitCompletion } from '../domain/types';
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
jest.mock('uniwind', () => ({ useCSSVariable: () => '#6C63FF' }));

const habit: Habit = {
  id: 4,
  title: 'Read every day',
  description: 'Read ten pages before bed.',
  emoji: '📖',
  colorHex: '#6C63FF',
  timeOfDay: 'evening',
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
    const { getByText, getByTestId } = await mountDetails();

    await waitFor(() => expect(getByText('Read every day')).toBeTruthy());

    expect(getByText('Read ten pages before bed.')).toBeTruthy();
    expect(getByTestId('habit-detail-current-streak')).toBeTruthy();
    expect(getByTestId('habit-detail-best-streak')).toBeTruthy();
    expect(getByTestId('completion-2026-12-07')).toBeTruthy();
    expect(getByTestId('completion-2026-12-06')).toBeTruthy();
  });

  it('shows a not-found state for a deleted or archived habit', async () => {
    const { getByText } = await mountDetails([]);

    await waitFor(() => expect(getByText('Habit not found')).toBeTruthy());
  });

  it('returns to the previous screen using the accessible back action', async () => {
    const { getByLabelText } = await mountDetails();

    await waitFor(() => expect(getByLabelText('Back')).toBeTruthy());
    await fireEvent.press(getByLabelText('Back'));

    expect(router.back).toHaveBeenCalledTimes(1);
  });
});
