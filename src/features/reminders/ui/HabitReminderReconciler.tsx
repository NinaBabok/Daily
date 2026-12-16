import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useSQLiteContext } from 'expo-sqlite';

import { SQLiteHabitRepository } from '@/src/features/habits/data/SQLiteHabitRepository';
import { reconcileHabitReminders } from '../application/reconcileHabitReminders';
import {
  androidReminderScheduler,
  GENERAL_REMINDER_TYPE,
  HABIT_REMINDER_TYPE,
} from '../data/AndroidReminderScheduler';
import { registerReminderRefresh } from '../data/backgroundReminderTask';
import { useAppLocale } from '@/src/shared/i18n/LocaleProvider';

export function HabitReminderReconciler() {
  const database = useSQLiteContext();
  const { language } = useAppLocale();
  const handledResponseId = useRef<string | null>(null);

  const reconcile = useCallback(async () => {
    if (Platform.OS !== 'android') {
      return;
    }
    const repository = await SQLiteHabitRepository.create(database);
    await reconcileHabitReminders(repository, androidReminderScheduler, language, new Date());
    await registerReminderRefresh();
  }, [database, language]);

  useEffect(() => {
    const run = () => {
      void reconcile().catch((error: unknown) => {
        console.error('Could not reconcile habit reminders.', error);
      });
    };
    run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        run();
      }
    });
    return () => subscription.remove();
  }, [reconcile]);

  useEffect(() => {
    const handleResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
        return;
      }
      const { request, date } = response.notification;
      const responseId = `${request.identifier}:${date}`;
      if (handledResponseId.current === responseId) {
        return;
      }
      handledResponseId.current = responseId;
      Notifications.clearLastNotificationResponse();
      const { data } = request.content;
      if (data?.type === HABIT_REMINDER_TYPE) {
        if (typeof data.habitId === 'number' && Number.isSafeInteger(data.habitId) && data.habitId > 0) {
          router.navigate({ pathname: '/habits/[habitId]', params: { habitId: String(data.habitId) } });
          return;
        }
        console.warn('Habit reminder is missing a valid habit ID.');
      } else if (
        data?.type !== GENERAL_REMINDER_TYPE &&
        !(
          data?.type === undefined &&
          request.trigger &&
          'type' in request.trigger &&
          request.trigger.type === Notifications.SchedulableTriggerInputTypes.DAILY
        )
      ) {
        return;
      }
      router.navigate({
        pathname: '/(tabs)',
        params: { todayReminder: responseId },
      });
    };
    handleResponse(Notifications.getLastNotificationResponse());
    const subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);
    return () => subscription.remove();
  }, []);

  return null;
}
