import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AndroidReminderScheduler } from './AndroidReminderScheduler';

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  AndroidNotificationVisibility: { PRIVATE: 2 },
  SchedulableTriggerInputTypes: { DAILY: 'daily', DATE: 'date' },
}));

describe('AndroidReminderScheduler', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
  });

  it('reuses the existing daily reminder when its time is unchanged', async () => {
    let scheduleCalls = 0;
    const notifications = {
      setNotificationChannelAsync: async () => null,
      getAllScheduledNotificationsAsync: async () => [
        {
          identifier: 'daily-reminder-1',
          content: {
            title: 'Daily habit reminder',
            body: 'Take a moment for your daily habits.',
            data: { type: 'daily-general-reminder' },
          },
          trigger: { type: 'daily', hour: 20, minute: 0 },
        } as unknown as Notifications.NotificationRequest,
      ],
      scheduleNotificationAsync: async () => {
        scheduleCalls += 1;
        return 'unexpected';
      },
    } as unknown as typeof import('expo-notifications');
    const scheduler = new AndroidReminderScheduler(notifications);

    await expect(scheduler.scheduleDaily(20, 0, 'daily-reminder-1')).resolves.toBe('daily-reminder-1');

    expect(scheduleCalls).toBe(0);
  });

  it('creates a new reminder when the saved schedule no longer matches', async () => {
    let requestedTime: { hour: number; minute: number } | undefined;
    let requestedText: { title: string; body: string } | undefined;
    const notifications = {
      setNotificationChannelAsync: async () => null,
      getAllScheduledNotificationsAsync: async () => [],
      scheduleNotificationAsync: async (request: {
        content: { title: string; body: string };
        trigger: { hour: number; minute: number };
      }) => {
        requestedTime = request.trigger;
        requestedText = request.content;
        return 'daily-reminder-2';
      },
    } as unknown as typeof import('expo-notifications');
    const scheduler = new AndroidReminderScheduler(notifications);

    await expect(scheduler.scheduleDaily(21, 15, 'daily-reminder-1')).resolves.toBe('daily-reminder-2');

    expect(requestedTime).toMatchObject({ hour: 21, minute: 15 });
    expect(requestedText).toMatchObject({
      title: 'Daily habit reminder',
      body: 'Take a moment for your daily habits.',
      data: { type: 'daily-general-reminder' },
    });
  });

  it('replaces an existing English notification after switching the app to Italian', async () => {
    let requestedText: { title: string; body: string } | undefined;
    const notifications = {
      setNotificationChannelAsync: async () => null,
      getAllScheduledNotificationsAsync: async () => [
        {
          identifier: 'daily-reminder-1',
          content: {
            title: 'Daily habit reminder',
            body: 'Take a moment for your daily habits.',
          },
          trigger: { type: 'daily', hour: 20, minute: 0 },
        } as Notifications.NotificationRequest,
      ],
      scheduleNotificationAsync: async (request: { content: { title: string; body: string } }) => {
        requestedText = request.content;
        return 'daily-reminder-italian';
      },
    } as unknown as typeof import('expo-notifications');
    const scheduler = new AndroidReminderScheduler(notifications);

    await expect(scheduler.scheduleDaily(20, 0, 'daily-reminder-1', 'it')).resolves.toBe(
      'daily-reminder-italian',
    );

    expect(requestedText).toMatchObject({
      title: 'Promemoria abitudini',
      body: 'Dedica un momento alle tue abitudini di oggi.',
    });
  });

  it('cancels a saved reminder when disabling reminders', async () => {
    let canceledId: string | null = null;
    const notifications = {
      cancelScheduledNotificationAsync: async (id: string) => {
        canceledId = id;
      },
    } as unknown as typeof import('expo-notifications');
    const scheduler = new AndroidReminderScheduler(notifications);

    await scheduler.cancel('daily-reminder-1');

    expect(canceledId).toBe('daily-reminder-1');
  });

  it('reports notification permission denial without enabling reminders', async () => {
    let permissionRequested = false;
    const notifications = {
      setNotificationChannelAsync: async () => null,
      getPermissionsAsync: async () => ({ granted: false }),
      requestPermissionsAsync: async () => {
        permissionRequested = true;
        return { granted: false };
      },
    } as unknown as typeof import('expo-notifications');
    const scheduler = new AndroidReminderScheduler(notifications);

    await expect(scheduler.requestPermission()).resolves.toBe(false);
    expect(permissionRequested).toBe(true);
  });

  it('updates old habit reminder titles and reuses them until the name or language changes', async () => {
    const scheduled: Notifications.NotificationRequest[] = [];
    let scheduleCalls = 0;
    const notifications = {
      setNotificationChannelAsync: async () => null,
      getPermissionsAsync: async () => ({ granted: true }),
      getAllScheduledNotificationsAsync: async () => scheduled,
      scheduleNotificationAsync: async (request: {
        content: Notifications.NotificationContentInput;
        trigger: Notifications.NotificationTriggerInput;
      }) => {
        scheduleCalls += 1;
        scheduled.push({
          identifier: `habit-${scheduleCalls}`,
          content: request.content,
          trigger: request.trigger,
        } as Notifications.NotificationRequest);
        return `habit-${scheduleCalls}`;
      },
      cancelScheduledNotificationAsync: async (identifier: string) => {
        const index = scheduled.findIndex((request) => request.identifier === identifier);
        if (index >= 0) {
          scheduled.splice(index, 1);
        }
      },
    } as unknown as typeof import('expo-notifications');
    const scheduler = new AndroidReminderScheduler(notifications);
    const occurrence = {
      habitId: 7,
      habitTitle: 'Read',
      date: '2025-12-01' as import('@/src/features/habits/domain/types').DateOnly,
      scheduledAt: new Date(2025, 11, 1, 8, 30).getTime(),
    };
    scheduled.push({
      identifier: 'legacy-habit-title',
      content: {
        title: occurrence.habitTitle,
        subtitle: null,
        body: 'Tap to open this habit in Daily.',
        data: {
          type: 'daily-habit-reminder',
          habitId: occurrence.habitId,
          date: occurrence.date,
          scheduledAt: occurrence.scheduledAt,
        },
        categoryIdentifier: null,
        sound: null,
        threadIdentifier: null,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(occurrence.scheduledAt),
      },
    });

    await scheduler.reconcileHabitReminders([occurrence], 'en');
    await scheduler.reconcileHabitReminders([occurrence], 'en');

    expect(scheduleCalls).toBe(1);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toMatchObject({
      content: {
        title: 'It’s time for Read',
        body: 'Tap to open this habit in Daily.',
        data: {
          type: 'daily-habit-reminder',
          habitId: 7,
          date: '2025-12-01',
          scheduledAt: occurrence.scheduledAt,
        },
      },
      trigger: { type: 'date', date: new Date(occurrence.scheduledAt) },
    });

    await scheduler.reconcileHabitReminders([{ ...occurrence, habitTitle: 'Read a book' }], 'en');
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toMatchObject({
      identifier: 'habit-2',
      content: { title: 'It’s time for Read a book' },
    });

    await scheduler.reconcileHabitReminders([{ ...occurrence, habitTitle: 'Read a book' }], 'fr');
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.content.title).toBe('C’est le moment de Read a book');
  });

  it('cancels stale habit occurrences after completion or when permission is revoked', async () => {
    const canceled: string[] = [];
    const notifications = {
      setNotificationChannelAsync: async () => null,
      getPermissionsAsync: async () => ({ granted: false }),
      getAllScheduledNotificationsAsync: async () => [
        {
          identifier: 'habit-stale',
          content: {
            title: null,
            subtitle: null,
            body: null,
            data: {
              type: 'daily-habit-reminder',
              habitId: 7,
              date: '2025-12-01',
              scheduledAt: new Date(2025, 11, 1, 8, 30).getTime(),
            },
            categoryIdentifier: null,
            sound: null,
          },
          trigger: { type: 'date' },
        } as unknown as Notifications.NotificationRequest,
      ],
      cancelScheduledNotificationAsync: async (identifier: string) => {
        canceled.push(identifier);
      },
    } as unknown as typeof import('expo-notifications');
    const scheduler = new AndroidReminderScheduler(notifications);

    await scheduler.reconcileHabitReminders([], 'en');

    expect(canceled).toEqual(['habit-stale']);
  });
});
