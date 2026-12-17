import type { SQLiteDatabase } from 'expo-sqlite';

import { parseDateOnly } from '../domain/date';

const CURRENT_SCHEMA_VERSION = 12;
const SINGLE_TIME_SCHEMA_VERSION = 11;
const PRE_TARGET_SCHEMA_VERSION = 10;
const SCHEDULE_HISTORY_SCHEMA_VERSION = 6;
const REMINDER_SCHEMA_VERSION = 7;
const SOFT_DELETE_SCHEMA_VERSION = 8;
const THEME_SCHEMA_VERSION = 9;
// Preserve existing targets and quantities above the current editor limit.
export const STORED_DAILY_TARGET_LIMIT = 999;

const currentSchema = `
  CREATE TABLE habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 280),
    emoji TEXT NOT NULL,
    color_hex TEXT NOT NULL CHECK (color_hex GLOB '#[0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F]'),
    time_of_day_mask INTEGER NOT NULL CHECK (typeof(time_of_day_mask) = 'integer' AND time_of_day_mask BETWEEN 0 AND 7),
    reminder_hour INTEGER CHECK (reminder_hour IS NULL OR reminder_hour BETWEEN 0 AND 23),
    reminder_minute INTEGER CHECK (reminder_minute IS NULL OR reminder_minute BETWEEN 0 AND 59),
    starts_on TEXT NOT NULL CHECK (starts_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    inactive_from TEXT CHECK (
      inactive_from IS NULL OR
      inactive_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    ),
    created_at INTEGER NOT NULL
  );

  CREATE TRIGGER habits_reminder_time_insert_check
  BEFORE INSERT ON habits
  WHEN (NEW.reminder_hour IS NULL) != (NEW.reminder_minute IS NULL)
  BEGIN
    SELECT RAISE(ABORT, 'reminder time must include both hour and minute');
  END;

  CREATE TRIGGER habits_reminder_time_update_check
  BEFORE UPDATE OF reminder_hour, reminder_minute ON habits
  WHEN (NEW.reminder_hour IS NULL) != (NEW.reminder_minute IS NULL)
  BEGIN
    SELECT RAISE(ABORT, 'reminder time must include both hour and minute');
  END;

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
    language TEXT CHECK (language IS NULL OR language IN ('hr', 'en', 'fr', 'es', 'it')),
    theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark'))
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
  await database.execAsync('PRAGMA foreign_keys = ON;');
  const row = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Database version ${version} is newer than supported version ${CURRENT_SCHEMA_VERSION}.`);
  }
  if (version === CURRENT_SCHEMA_VERSION) {
    return;
  }
  if (
    version !== 0 &&
    version !== SINGLE_TIME_SCHEMA_VERSION &&
    version !== PRE_TARGET_SCHEMA_VERSION &&
    version !== SCHEDULE_HISTORY_SCHEMA_VERSION &&
    version !== REMINDER_SCHEMA_VERSION &&
    version !== SOFT_DELETE_SCHEMA_VERSION &&
    version !== THEME_SCHEMA_VERSION
  ) {
    throw new Error(
      `Unsupported pre-release database version ${version}. Reset the local app database to continue.`,
    );
  }

  await database.withExclusiveTransactionAsync(async (transaction) => {
    if (version === 0) {
      await transaction.execAsync(currentSchema);
    } else if (version === SCHEDULE_HISTORY_SCHEMA_VERSION) {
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

    if (version === SCHEDULE_HISTORY_SCHEMA_VERSION || version === REMINDER_SCHEMA_VERSION) {
      await transaction.execAsync(`
        ALTER TABLE habits ADD COLUMN reminder_hour INTEGER
          CHECK (reminder_hour IS NULL OR reminder_hour BETWEEN 0 AND 23);
        ALTER TABLE habits ADD COLUMN reminder_minute INTEGER
          CHECK (reminder_minute IS NULL OR reminder_minute BETWEEN 0 AND 59);

        CREATE TRIGGER habits_reminder_time_insert_check
        BEFORE INSERT ON habits
        WHEN (NEW.reminder_hour IS NULL) != (NEW.reminder_minute IS NULL)
        BEGIN
          SELECT RAISE(ABORT, 'reminder time must include both hour and minute');
        END;

        CREATE TRIGGER habits_reminder_time_update_check
        BEFORE UPDATE OF reminder_hour, reminder_minute ON habits
        WHEN (NEW.reminder_hour IS NULL) != (NEW.reminder_minute IS NULL)
        BEGIN
          SELECT RAISE(ABORT, 'reminder time must include both hour and minute');
        END;
      `);
    }

    if (version !== 0 && version < PRE_TARGET_SCHEMA_VERSION) {
      await transaction.runAsync(`
        DELETE FROM habit_completions
        WHERE habit_id IN (SELECT id FROM habits WHERE inactive_from IS NOT NULL)
      `);
      await transaction.runAsync(`
        DELETE FROM habit_schedules
        WHERE habit_id IN (SELECT id FROM habits WHERE inactive_from IS NOT NULL)
      `);
      await transaction.runAsync('DELETE FROM habits WHERE inactive_from IS NOT NULL');
      await transaction.execAsync(`
        ALTER TABLE app_settings ADD COLUMN theme TEXT NOT NULL DEFAULT 'system'
          CHECK (theme IN ('system', 'light', 'dark'));
      `);
    }

    if (version < SINGLE_TIME_SCHEMA_VERSION) {
      await transaction.execAsync(`
        ALTER TABLE habit_completions ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1
          CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND ${STORED_DAILY_TARGET_LIMIT});
        CREATE TABLE habit_targets (
          habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
          effective_from TEXT NOT NULL CHECK (
            effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
          ),
          target INTEGER NOT NULL CHECK (typeof(target) = 'integer' AND target BETWEEN 1 AND ${STORED_DAILY_TARGET_LIMIT}),
          PRIMARY KEY (habit_id, effective_from)
        );
      `);
    }

    if (version !== 0) {
      await transaction.execAsync(`
        ALTER TABLE habits ADD COLUMN time_of_day_mask INTEGER NOT NULL DEFAULT 0
          CHECK (typeof(time_of_day_mask) = 'integer' AND time_of_day_mask BETWEEN 0 AND 7);
        UPDATE habits SET time_of_day_mask = CASE time_of_day
          WHEN 'anytime' THEN 0 WHEN 'morning' THEN 1 WHEN 'afternoon' THEN 2 WHEN 'evening' THEN 4
        END;
        ALTER TABLE habits DROP COLUMN time_of_day;
      `);
    }

    await transaction.execAsync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
  });
}
