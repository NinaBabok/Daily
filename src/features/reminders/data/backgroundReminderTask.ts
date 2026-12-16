import { Platform } from 'react-native';
import { BackgroundTaskResult, registerTaskAsync } from 'expo-background-task';
import { defineTask, isTaskRegisteredAsync } from 'expo-task-manager';
import { openDatabaseAsync } from 'expo-sqlite';
import { getLocales } from 'expo-localization';

import { SQLiteHabitRepository } from '@/src/features/habits/data/SQLiteHabitRepository';
import { SQLiteLanguagePreferenceRepository } from '@/src/features/settings/data/SQLiteLanguagePreferenceRepository';
import { i18nReady, languageForPreference } from '@/src/shared/i18n/i18n';
import { reconcileHabitReminders } from '../application/reconcileHabitReminders';
import { androidReminderScheduler } from './AndroidReminderScheduler';

const taskName = 'daily.refresh-habit-reminders';

if (Platform.OS === 'android') {
  defineTask(taskName, async () => {
    try {
      const database = await openDatabaseAsync('daily.db', { useNewConnection: true });
      try {
        const repository = await SQLiteHabitRepository.create(database);
        const preference = await new SQLiteLanguagePreferenceRepository(database).get();
        await i18nReady;
        const language = languageForPreference(preference, getLocales()[0]?.languageTag ?? 'en');
        await reconcileHabitReminders(repository, androidReminderScheduler, language, new Date());
      } finally {
        await database.closeAsync();
      }
      return BackgroundTaskResult.Success;
    } catch (error) {
      console.error('Background habit reminder refresh failed.', error);
      return BackgroundTaskResult.Failed;
    }
  });
}

export async function registerReminderRefresh(): Promise<void> {
  if (Platform.OS === 'android' && !(await isTaskRegisteredAsync(taskName))) {
    await registerTaskAsync(taskName, { minimumInterval: 12 * 60 });
  }
}
