import { act, render } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';

import { HabitReminderReconciler } from './HabitReminderReconciler';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));
jest.mock('@/src/shared/i18n/LocaleProvider', () => ({ useAppLocale: () => ({ language: 'en' }) }));
jest.mock('../application/reconcileHabitReminders', () => ({
  reconcileHabitReminders: jest.fn(async () => undefined),
}));
jest.mock('../data/backgroundReminderTask', () => ({
  registerReminderRefresh: jest.fn(async () => undefined),
}));
jest.mock('@/src/features/habits/data/SQLiteHabitRepository', () => ({
  SQLiteHabitRepository: { create: jest.fn(async () => ({})) },
}));
jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'default',
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
  getLastNotificationResponse: jest.fn(),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
}));

function notificationTap(
  data: Record<string, unknown>,
  date: number,
  trigger: Notifications.NotificationRequest['trigger'] = null,
): Notifications.NotificationResponse {
  return {
    actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
    notification: {
      date,
      request: {
        identifier: 'reminder',
        trigger,
        content: {
          title: null,
          subtitle: null,
          body: null,
          data,
          categoryIdentifier: null,
          sound: null,
          threadIdentifier: null,
        },
      },
    },
  };
}

describe('reminder notification taps', () => {
  const subscribe = jest.mocked(Notifications.addNotificationResponseReceivedListener);
  const lastResponse = jest.mocked(Notifications.getLastNotificationResponse);

  beforeEach(() => {
    subscribe.mockReturnValue({ remove: jest.fn() });
    lastResponse.mockReturnValue(null);
  });

  it('opens the habit on launch and ignores the duplicate response from the live listener', async () => {
    const response = notificationTap({ type: 'daily-habit-reminder', habitId: 7 }, 100);
    lastResponse.mockReturnValue(response);
    await render(<HabitReminderReconciler />);
    await act(() => subscribe.mock.calls[0][0](response));

    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/habits/[habitId]',
      params: { habitId: '7' },
    });
  });

  it('opens Today for legacy general reminders and for each delivery of the same recurring reminder', async () => {
    await render(<HabitReminderReconciler />);
    const listener = subscribe.mock.calls[0][0];
    await act(() => {
      listener(
        notificationTap({}, 100, {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: 20,
          minute: 0,
        }),
      );
      listener(notificationTap({ type: 'daily-general-reminder' }, 200));
      listener(notificationTap({ type: 'daily-general-reminder' }, 300));
    });

    expect(jest.mocked(router.navigate).mock.calls).toEqual(
      [100, 200, 300].map((date) => [{ pathname: '/(tabs)', params: { todayReminder: `reminder:${date}` } }]),
    );
  });
});
