import type { SQLiteDatabase } from 'expo-sqlite';

import type { ReminderPreferencesRepository } from '../application/ReminderPreferencesRepository';
import { DEFAULT_REMINDER_PREFERENCES, type ReminderPreferences } from '../domain/reminderPreferences';

interface ReminderPreferencesRow {
  readonly enabled: number;
  readonly hour: number;
  readonly minute: number;
  readonly notification_id: string | null;
}

export class SQLiteReminderPreferencesRepository implements ReminderPreferencesRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async get(): Promise<ReminderPreferences> {
    const row = await this.database.getFirstAsync<ReminderPreferencesRow>(
      'SELECT enabled, hour, minute, notification_id FROM reminder_preferences WHERE id = 1',
    );
    if (!row) {
      return DEFAULT_REMINDER_PREFERENCES;
    }

    return {
      enabled: row.enabled === 1,
      hour: row.hour,
      minute: row.minute,
      notificationId: row.notification_id,
    };
  }

  async save(preferences: ReminderPreferences): Promise<void> {
    const result = await this.database.runAsync(
      `UPDATE reminder_preferences
       SET enabled = ?, hour = ?, minute = ?, notification_id = ?
       WHERE id = 1`,
      preferences.enabled ? 1 : 0,
      preferences.hour,
      preferences.minute,
      preferences.notificationId,
    );
    if (result.changes !== 1) {
      throw new Error('Reminder preferences could not be saved.');
    }
  }
}
