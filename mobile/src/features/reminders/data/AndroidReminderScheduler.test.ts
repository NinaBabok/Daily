import { Platform } from 'react-native';
import type * as Notifications from 'expo-notifications';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AndroidReminderScheduler } from './AndroidReminderScheduler';

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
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
          },
          trigger: { type: 'daily', hour: 20, minute: 0 },
        } as Notifications.NotificationRequest,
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
});
