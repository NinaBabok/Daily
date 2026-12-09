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
jest.mock('uniwind', () => ({ useCSSVariable: () => '#6C63FF' }));

const habit: Habit = {
  id: 1,
  title: 'Read',
  description: '',
  emoji: '📖',
  colorHex: '#6C63FF',
  timeOfDay: 'evening',
  frequency: 'daily',
  createdAt: 1,
  archivedAt: null,
};

afterEach(() => {
  jest.restoreAllMocks();
  mockFocusEffect = undefined;
});

describe('InsightsScreen', () => {
  it('reloads progress whenever the screen regains focus', async () => {
    const repository = {
      listActive: jest.fn<() => Promise<readonly Habit[]>>().mockResolvedValueOnce([]).mockResolvedValueOnce([habit]),
      listCompletions: jest
        .fn<(habitId: number) => Promise<readonly HabitCompletion[]>>()
        .mockResolvedValue([{ habitId: habit.id, date: '2026-12-09' as DateOnly, completedAt: 1 }]),
    };
    jest
      .spyOn(SQLiteHabitRepository, 'create')
      .mockResolvedValue(repository as unknown as SQLiteHabitRepository);
    const { getByTestId, getByText } = await render(<InsightsScreen />);
    const focus = mockFocusEffect;

    expect(focus).toBeDefined();
    const leaveInitialFocus = focus?.();
    await waitFor(() => expect(getByText('Your progress starts here.')).toBeTruthy());
    expect(repository.listActive).toHaveBeenCalledTimes(1);

    leaveInitialFocus?.();
    const leaveNextFocus = focus?.();
    await waitFor(() => expect(repository.listActive).toHaveBeenCalledTimes(2));
    expect(getByTestId('current-streak-1')).toBeTruthy();
    expect(repository.listCompletions).toHaveBeenCalledWith(habit.id);
    leaveNextFocus?.();
  });
});
