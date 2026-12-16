import { describe, expect, it, jest } from '@jest/globals';
import { Platform } from 'react-native';
import { openDatabaseAsync } from 'expo-sqlite';
import { defineTask, isTaskRegisteredAsync } from 'expo-task-manager';
import { BackgroundTaskResult, registerTaskAsync } from 'expo-background-task';
import { androidReminderScheduler } from './AndroidReminderScheduler';

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn(), isTaskRegisteredAsync: jest.fn() }));
jest.mock('expo-background-task', () => ({
  BackgroundTaskResult: { Success: 1, Failed: 2 },
  registerTaskAsync: jest.fn(),
}));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => ({
    getFirstAsync: async () => ({ language: 'hr' }),
    closeAsync: jest.fn(),
  })),
}));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-US' }] }));
jest.mock('./AndroidReminderScheduler', () => ({
  androidReminderScheduler: { reconcileHabitReminders: jest.fn() },
}));
jest.mock('@/src/features/habits/data/SQLiteHabitRepository', () => ({
  SQLiteHabitRepository: {
    create: async () => ({
      listAll: async () => [
        {
          id: 8,
          title: 'Read',
          startsOn: '2026-12-01',
          inactiveFrom: null,
          reminderTime: { hour: 10, minute: 0 },
          schedulePeriods: [{ effectiveFrom: '2026-12-01', scheduledDays: [1] }],
        },
      ],
      listCompletions: async () => [],
    }),
  },
}));

describe('Android background reminder refresh', () => {
  it('registers once and replenishes from persisted preferences without a mounted screen', async () => {
    const original = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    try {
      jest.useFakeTimers().setSystemTime(new Date(2026, 11, 14, 8));
      const { registerReminderRefresh } =
        jest.requireActual<typeof import('./backgroundReminderTask')>('./backgroundReminderTask');
      jest.mocked(isTaskRegisteredAsync).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      await registerReminderRefresh();
      await registerReminderRefresh();
      expect(registerTaskAsync).toHaveBeenCalledTimes(1);
      const definition = jest.mocked(defineTask).mock.calls[0];
      expect(registerTaskAsync).toHaveBeenCalledWith(definition[0], { minimumInterval: 720 });

      const run = () =>
        definition[1]({
          data: {},
          error: null,
          executionInfo: { taskName: definition[0], eventId: 'refresh' },
        });
      expect(await run()).toBe(BackgroundTaskResult.Success);
      jest.setSystemTime(new Date(2026, 11, 21, 8));
      expect(await run()).toBe(BackgroundTaskResult.Success);
      expect(androidReminderScheduler.reconcileHabitReminders).toHaveBeenLastCalledWith(
        [expect.objectContaining({ habitId: 8, habitTitle: 'Read', date: '2026-12-21' })],
        'hr',
      );
      expect(openDatabaseAsync).toHaveBeenLastCalledWith('daily.db', { useNewConnection: true });
    } finally {
      jest.useRealTimers();
      Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
    }
  });
});
