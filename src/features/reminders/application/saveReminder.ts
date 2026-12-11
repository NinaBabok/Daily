import type { ReminderPreferences } from '../domain/reminderPreferences';
import type { ReminderPreferencesRepository } from './ReminderPreferencesRepository';
import type { ReminderScheduler } from './ReminderScheduler';
import type { AppLanguage } from '@/src/shared/i18n/languages';

export type SaveReminderResult =
  | { readonly status: 'disabled'; readonly preferences: ReminderPreferences }
  | { readonly status: 'permission-denied'; readonly preferences: ReminderPreferences }
  | { readonly status: 'scheduled'; readonly preferences: ReminderPreferences };

export async function saveReminder(
  repository: ReminderPreferencesRepository,
  scheduler: ReminderScheduler,
  preferences: ReminderPreferences,
  language: AppLanguage = 'en',
): Promise<SaveReminderResult> {
  if (!preferences.enabled) {
    await scheduler.cancel(preferences.notificationId);
    const disabled = { ...preferences, enabled: false, notificationId: null };
    await repository.save(disabled);
    return { status: 'disabled', preferences: disabled };
  }

  if (!(await scheduler.requestPermission(language))) {
    await scheduler.cancel(preferences.notificationId).catch(() => undefined);
    const disabled = { ...preferences, enabled: false, notificationId: null };
    await repository.save(disabled);
    return { status: 'permission-denied', preferences: disabled };
  }

  const notificationId = await scheduler.scheduleDaily(
    preferences.hour,
    preferences.minute,
    preferences.notificationId,
    language,
  );
  const scheduled = { ...preferences, notificationId };
  try {
    await repository.save(scheduled);
  } catch (error) {
    await scheduler.cancel(notificationId).catch(() => undefined);
    throw error;
  }

  if (preferences.notificationId !== notificationId) {
    await scheduler.cancel(preferences.notificationId);
  }
  return { status: 'scheduled', preferences: scheduled };
}
