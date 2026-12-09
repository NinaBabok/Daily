import type { SQLiteDatabase } from 'expo-sqlite';

const CURRENT_SCHEMA_VERSION = 3;

export async function migrateDatabase(database: SQLiteDatabase): Promise<void> {
  const row = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Database version ${version} is newer than supported version ${CURRENT_SCHEMA_VERSION}.`);
  }
  if (version === CURRENT_SCHEMA_VERSION) {
    return;
  }

  await database.withExclusiveTransactionAsync(async (transaction) => {
    if (version < 1) {
      await transaction.execAsync(`
        CREATE TABLE habits (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
          description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 280),
          emoji TEXT NOT NULL,
          color_hex TEXT NOT NULL CHECK (color_hex GLOB '#[0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F]'),
          time_of_day TEXT NOT NULL CHECK (time_of_day IN ('anytime', 'morning', 'afternoon', 'evening')),
          frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekdays', 'weekends')),
          created_at INTEGER NOT NULL,
          archived_at INTEGER
        );

        CREATE TABLE habit_completions (
          habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
          date TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
          completed_at INTEGER NOT NULL,
          PRIMARY KEY (habit_id, date)
        );

        CREATE INDEX habit_completions_date_idx ON habit_completions(date);
        PRAGMA user_version = 1;
      `);
    }

    if (version < 2) {
      await transaction.execAsync(`
        CREATE TABLE reminder_preferences (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
          hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
          minute INTEGER NOT NULL CHECK (minute BETWEEN 0 AND 59),
          notification_id TEXT
        );

        INSERT INTO reminder_preferences (id, enabled, hour, minute, notification_id)
        VALUES (1, 0, 20, 0, NULL);

        PRAGMA user_version = 2;
      `);
    }

    if (version < 3) {
      await transaction.execAsync(`
        CREATE TABLE app_settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          language TEXT CHECK (language IS NULL OR language IN ('hr', 'en', 'fr', 'es', 'it'))
        );

        INSERT INTO app_settings (id, language) VALUES (1, NULL);
        PRAGMA user_version = 3;
      `);
    }
  });
}
