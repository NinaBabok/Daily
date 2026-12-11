import type { SQLiteDatabase } from 'expo-sqlite';

import { parseDateOnly } from '../domain/date';

const CURRENT_SCHEMA_VERSION = 7;
const PRE_RELEASE_SCHEMA_VERSION = 6;

const currentSchema = `
  CREATE TABLE habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 280),
    emoji TEXT NOT NULL,
    color_hex TEXT NOT NULL CHECK (color_hex GLOB '#[0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F]'),
    time_of_day TEXT NOT NULL CHECK (time_of_day IN ('anytime', 'morning', 'afternoon', 'evening')),
    starts_on TEXT NOT NULL CHECK (starts_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    inactive_from TEXT CHECK (
      inactive_from IS NULL OR
      inactive_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    ),
    created_at INTEGER NOT NULL
  );

  CREATE TABLE habit_schedules (
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    effective_from TEXT NOT NULL CHECK (
      effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    ),
    weekday_mask INTEGER NOT NULL CHECK (weekday_mask BETWEEN 1 AND 127),
    PRIMARY KEY (habit_id, effective_from)
  );

  CREATE TABLE habit_completions (
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    date TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    completed_at INTEGER NOT NULL,
    PRIMARY KEY (habit_id, date)
  );

  CREATE TABLE reminder_preferences (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
    hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
    minute INTEGER NOT NULL CHECK (minute BETWEEN 0 AND 59),
    notification_id TEXT
  );

  INSERT INTO reminder_preferences (id, enabled, hour, minute, notification_id)
  VALUES (1, 0, 20, 0, NULL);

  CREATE TABLE app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    language TEXT CHECK (language IS NULL OR language IN ('hr', 'en', 'fr', 'es', 'it'))
  );

  INSERT INTO app_settings (id, language) VALUES (1, NULL);
`;

function legacyWeekdaysToMask(value: string): number {
  if (!/^[0-6](,[0-6])*$/.test(value)) {
    throw new Error(`Stored habit schedule is invalid: ${value}`);
  }
  const days = value.split(',').map(Number);
  if (new Set(days).size !== days.length) {
    throw new Error(`Stored habit schedule contains duplicate days: ${value}`);
  }
  return days.reduce((mask, day) => mask | (1 << day), 0);
}

export async function migrateDatabase(database: SQLiteDatabase): Promise<void> {
  const row = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Database version ${version} is newer than supported version ${CURRENT_SCHEMA_VERSION}.`);
  }
  if (version === CURRENT_SCHEMA_VERSION) {
    return;
  }
  if (version !== 0 && version !== PRE_RELEASE_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported pre-release database version ${version}. Reset the local app database to continue.`,
    );
  }

  await database.withExclusiveTransactionAsync(async (transaction) => {
    if (version === 0) {
      await transaction.execAsync(currentSchema);
    } else {
      await transaction.execAsync(`
        CREATE TABLE habit_schedules (
          habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
          effective_from TEXT NOT NULL CHECK (
            effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
          ),
          weekday_mask INTEGER NOT NULL CHECK (weekday_mask BETWEEN 1 AND 127),
          PRIMARY KEY (habit_id, effective_from)
        );
      `);

      const habits = await transaction.getAllAsync<{
        id: number;
        starts_on: string;
        scheduled_days: string;
      }>('SELECT id, starts_on, scheduled_days FROM habits');

      for (const habit of habits) {
        if (!parseDateOnly(habit.starts_on)) {
          throw new Error(`Stored habit start date is invalid: ${habit.starts_on}`);
        }
        await transaction.runAsync(
          'INSERT INTO habit_schedules (habit_id, effective_from, weekday_mask) VALUES (?, ?, ?)',
          habit.id,
          habit.starts_on,
          legacyWeekdaysToMask(habit.scheduled_days),
        );
      }

      await transaction.execAsync(`
        ALTER TABLE habits DROP COLUMN frequency;
        ALTER TABLE habits DROP COLUMN scheduled_days;
        ALTER TABLE habits DROP COLUMN archived_at;
      `);
    }

    await transaction.execAsync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
  });
}
