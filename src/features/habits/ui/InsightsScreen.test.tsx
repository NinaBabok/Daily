import { render, waitFor, within } from '@testing-library/react-native';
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
  timesOfDay: ['evening'],
  reminderTime: null,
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
    const { getByTestId } = await render(<InsightsScreen />);

    const leaveFocus = mockFocusEffect?.();
    await waitFor(() => expect(getByTestId('current-streak-1')).toBeTruthy());
    expect(within(getByTestId('current-streak-1')).getByText('0 days')).toBeTruthy();
    expect(getByTestId('best-all-habits-streak-value').props.children).toBe('0 days');
    const allHabitsRecord = within(getByTestId('best-all-habits-streak'));
    expect(allHabitsRecord.getByText('All scheduled habits completed')).toBeTruthy();
    expect(allHabitsRecord.queryByText(/^Current:/)).toBeNull();
    expect(getByTestId('best-single-habit-streak-name').props.children).toBe('Read');
    leaveFocus?.();
  });

  it('shows the best all-habits streak and names the habit with the best individual streak', async () => {
    const secondHabit: Habit = { ...habit, id: 2, title: 'Stretch' };
    const completions: Readonly<Record<number, readonly HabitCompletion[]>> = {
      [habit.id]: ['2026-12-07', '2026-12-08', '2026-12-09'].map((date) => ({
        habitId: habit.id,
        date: date as DateOnly,
        completedAt: 1,
      })),
      [secondHabit.id]: ['2026-12-08', '2026-12-09'].map((date) => ({
        habitId: secondHabit.id,
        date: date as DateOnly,
        completedAt: 1,
      })),
    };
    const repository = {
      listAll: jest.fn<() => Promise<readonly Habit[]>>().mockResolvedValue([habit, secondHabit]),
      listCompletions: jest
        .fn<(habitId: number) => Promise<readonly HabitCompletion[]>>()
        .mockImplementation(async (habitId) => completions[habitId] ?? []),
    };
    jest
      .spyOn(SQLiteHabitRepository, 'create')
      .mockResolvedValue(repository as unknown as SQLiteHabitRepository);
    const { getByTestId } = await render(<InsightsScreen />);

    const leaveFocus = mockFocusEffect?.();
    await waitFor(() => expect(getByTestId('best-all-habits-streak-value').props.children).toBe('2 days'));
    expect(getByTestId('best-single-habit-streak-value').props.children).toBe('3 days');
    expect(getByTestId('best-single-habit-streak-name').props.children).toBe('Read');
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

  it('updates the all-habits record after the last scheduled habit is completed', async () => {
    const secondHabit = { ...habit, id: 2, title: 'Stretch' };
    const today = '2026-12-09' as DateOnly;
    let finishedSecondHabit = false;
    const repository = {
      listAll: async () => [habit, secondHabit],
      listCompletions: async (habitId: number) => {
        const dates = ['2026-12-06', '2026-12-07', '2026-12-08'] as DateOnly[];
        if (habitId === habit.id || finishedSecondHabit) {
          dates.push(today);
        }
        return dates.map((date) => ({ habitId, date, completedAt: 1 }));
      },
    };
    jest
      .spyOn(SQLiteHabitRepository, 'create')
      .mockResolvedValue(repository as unknown as SQLiteHabitRepository);
    const { getByTestId } = await render(<InsightsScreen />);

    const leaveInitialFocus = mockFocusEffect?.();
    await waitFor(() => {
      expect(getByTestId('best-all-habits-streak-value').props.children).toBe('3 days');
    });
    leaveInitialFocus?.();

    finishedSecondHabit = true;
    const leaveNextFocus = mockFocusEffect?.();
    await waitFor(() => {
      expect(getByTestId('best-all-habits-streak-value').props.children).toBe('4 days');
    });
    leaveNextFocus?.();
  });
});
