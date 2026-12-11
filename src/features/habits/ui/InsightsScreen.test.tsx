import { render, waitFor } from '@testing-library/react-native';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import type { DateOnly, Habit, HabitCompletion } from '../domain/types';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import InsightsScreen from './InsightsScreen';

let mockFocusEffect: (() => void | (() => void)) | undefined;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn(() => ({})) }));
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn() },
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockFocusEffect = effect;
  },
}));
jest.mock('@/src/shared/hooks/useToday', () => ({ useToday: () => '2026-12-09' }));
jest.mock('uniwind', () => ({
  useCSSVariable: () => '#6C63FF',
  withUniwind: (component: unknown) => component,
}));

const habit: Habit = {
  id: 1,
  title: 'Read',
  description: '',
  emoji: '📖',
  colorHex: '#6C63FF',
  timeOfDay: 'evening',
  schedulePeriods: [{ effectiveFrom: '2026-12-01' as DateOnly, scheduledDays: [0, 1, 2, 3, 4, 5, 6] }],
  startsOn: '2026-12-01' as DateOnly,
  inactiveFrom: null,
  createdAt: 1,
};

afterEach(() => {
  jest.restoreAllMocks();
  mockFocusEffect = undefined;
});

describe('InsightsScreen', () => {
  it('loads progress for a newly created habit whose schedule excludes its start day', async () => {
    const newHabit: Habit = {
      ...habit,
      startsOn: '2026-12-09' as DateOnly,
      schedulePeriods: [{ effectiveFrom: '2026-12-09' as DateOnly, scheduledDays: [1] }],
    };
    const repository = {
      listAll: jest.fn<() => Promise<readonly Habit[]>>().mockResolvedValue([newHabit]),
      listCompletions: jest.fn<() => Promise<readonly HabitCompletion[]>>().mockResolvedValue([]),
    };
    jest
      .spyOn(SQLiteHabitRepository, 'create')
      .mockResolvedValue(repository as unknown as SQLiteHabitRepository);
    const { getByTestId, getByText } = await render(<InsightsScreen />);

    const leaveFocus = mockFocusEffect?.();
    await waitFor(() => expect(getByTestId('current-streak-1')).toBeTruthy());
    expect(getByText('0 days')).toBeTruthy();
    leaveFocus?.();
  });

  it('reloads progress whenever the screen regains focus', async () => {
    const repository = {
      listAll: jest
        .fn<() => Promise<readonly Habit[]>>()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([habit]),
      listCompletions: jest
        .fn<(habitId: number) => Promise<readonly HabitCompletion[]>>()
        .mockResolvedValue([{ habitId: habit.id, date: '2026-12-09' as DateOnly, completedAt: 1 }]),
    };
    jest
      .spyOn(SQLiteHabitRepository, 'create')
      .mockResolvedValue(repository as unknown as SQLiteHabitRepository);
    const { getByTestId, getByText, queryByText } = await render(<InsightsScreen />);
    const focus = mockFocusEffect;

    expect(focus).toBeDefined();
    const leaveInitialFocus = focus?.();
    await waitFor(() => expect(getByText('Your progress starts here.')).toBeTruthy());
    expect(queryByText('SMALL STEPS ADD UP')).toBeNull();
    expect(repository.listAll).toHaveBeenCalledTimes(1);

    leaveInitialFocus?.();
    const leaveNextFocus = focus?.();
    await waitFor(() => expect(repository.listAll).toHaveBeenCalledTimes(2));
    expect(getByTestId('current-streak-1')).toBeTruthy();
    expect(repository.listCompletions).toHaveBeenCalledWith(habit.id);
    leaveNextFocus?.();
  });
});
