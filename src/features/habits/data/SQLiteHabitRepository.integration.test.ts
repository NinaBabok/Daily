import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { afterEach, describe, expect, it } from '@jest/globals';

import type { DateOnly, HabitDraft } from '../domain/types';
import { DEFAULT_REMINDER_PREFERENCES } from '../../reminders/domain/reminderPreferences';
import { SQLiteReminderPreferencesRepository } from '../../reminders/data/SQLiteReminderPreferencesRepository';
import { SQLiteLanguagePreferenceRepository } from '../../settings/data/SQLiteLanguagePreferenceRepository';
import { SQLiteThemePreferenceRepository } from '../../settings/data/SQLiteThemePreferenceRepository';
import { SQLiteHabitRepository } from './SQLiteHabitRepository';
import { migrateDatabase } from './migrations';

class SQLiteEngineDatabase {
  private readonly database = new DatabaseSync(':memory:');

  asExpoDatabase(): SQLiteDatabase {
    return this as unknown as SQLiteDatabase;
  }

  async execAsync(sql: string): Promise<void> {
    this.database.exec(sql);
  }

  async getFirstAsync<T>(sql: string, ...parameters: unknown[]): Promise<T | null> {
    const row = this.database.prepare(sql).get(...(parameters as never[]));
    return (row as T | undefined) ?? null;
  }

  async getAllAsync<T>(sql: string, ...parameters: unknown[]): Promise<T[]> {
    return this.database.prepare(sql).all(...(parameters as never[])) as T[];
  }

  async runAsync(
    sql: string,
    ...parameters: unknown[]
  ): Promise<{ lastInsertRowId: number; changes: number }> {
    const result = this.database.prepare(sql).run(...(parameters as never[]));
    return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
  }

  async withExclusiveTransactionAsync(
    callback: (transaction: SQLiteDatabase) => Promise<void>,
  ): Promise<void> {
    this.database.exec('BEGIN EXCLUSIVE');
    try {
      await callback(this.asExpoDatabase());
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.database.close();
  }
}

const draft: HabitDraft = {
  title: 'Read',
  description: 'Ten pages',
  emoji: '📖',
  colorHex: '#10B981',
  timesOfDay: ['evening'],
  scheduledDays: [1, 2, 3, 4, 5],
  reminderTime: null,
};
const startsOn = '2025-01-01' as DateOnly;
const databases: SQLiteEngineDatabase[] = [];

const createRepository = async (): Promise<{
  database: SQLiteEngineDatabase;
  repository: SQLiteHabitRepository;
}> => {
  const database = new SQLiteEngineDatabase();
  databases.push(database);
  return { database, repository: await SQLiteHabitRepository.create(database.asExpoDatabase()) };
};

afterEach(() => {
  for (const database of databases.splice(0)) {
    database.close();
  }
});

describe('SQLiteHabitRepository against a real SQLite engine', () => {
  it('preserves older checkmarks after migration and counts only days that reach their date-specific target', async () => {
    const { database, repository } = await createRepository();
    const habit = await repository.create(draft, 100, startsOn);
    await repository.toggleCompletion(habit.id, startsOn, 200);
    await database.execAsync(`
      ALTER TABLE habits ADD COLUMN time_of_day TEXT NOT NULL DEFAULT 'evening';
      ALTER TABLE habits DROP COLUMN time_of_day_mask;
      DROP TABLE habit_targets;
      ALTER TABLE habit_completions DROP COLUMN quantity;
      PRAGMA user_version = 10;
    `);
    const upgraded = await SQLiteHabitRepository.create(database.asExpoDatabase());
    const countedDay = '2025-01-02' as DateOnly;
    await upgraded.update(habit.id, { ...draft, dailyTarget: 2 }, startsOn, countedDay);
    await upgraded.adjustProgress(habit.id, countedDay, 1, 201);
    const reloaded = await SQLiteHabitRepository.create(database.asExpoDatabase());
    expect(await reloaded.listProgress(habit.id)).toEqual([
      { habitId: habit.id, date: startsOn, completedAt: 200, quantity: 1, target: 1 },
      { habitId: habit.id, date: countedDay, completedAt: 201, quantity: 1, target: 2 },
    ]);
    expect((await reloaded.listCompletions(habit.id)).map(({ date }) => date)).toEqual([startsOn]);

    await reloaded.adjustProgress(habit.id, countedDay, 1, 202);
    await reloaded.adjustProgress(habit.id, countedDay, 1, 203);
    expect((await reloaded.listCompletions(habit.id)).map(({ date }) => date)).toEqual([
      startsOn,
      countedDay,
    ]);
    expect((await reloaded.listProgress(habit.id)).at(-1)?.quantity).toBe(2);

    await reloaded.update(habit.id, { ...draft, dailyTarget: 8 }, startsOn, '2025-01-03' as DateOnly);
    expect((await reloaded.listCompletions(habit.id)).map(({ date }) => date)).toEqual([
      startsOn,
      countedDay,
    ]);
    await reloaded.adjustProgress(habit.id, countedDay, -1, 204);
    expect((await reloaded.listCompletions(habit.id)).map(({ date }) => date)).toEqual([startsOn]);
    await reloaded.adjustProgress(habit.id, countedDay, -1, 205);
    expect((await reloaded.listProgress(habit.id)).map(({ date }) => date)).toEqual([startsOn]);
  });

  it('permanently deletes a habit and cascades its full history', async () => {
    const { database, repository } = await createRepository();
    const created = await repository.create(draft, 100, startsOn);
    expect(created.schedulePeriods).toEqual([
      { effectiveFrom: startsOn, scheduledDays: draft.scheduledDays },
    ]);

    await repository.toggleCompletion(created.id, '2025-01-02' as DateOnly, 200);
    await repository.update(created.id, { ...draft, scheduledDays: [0, 6] }, '2025-01-03' as DateOnly);
    await repository.delete(created.id);

    expect(await repository.listAll()).toEqual([]);
    expect(await repository.listCompletions(created.id)).toEqual([]);
    expect(
      await database.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM habit_schedules WHERE habit_id = ?',
        created.id,
      ),
    ).toEqual({ count: 0 });
    expect(
      await database.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM habit_completions WHERE habit_id = ?',
        created.id,
      ),
    ).toEqual({ count: 0 });
  });

  it('changes frequency from the selected date and replaces only later schedule periods', async () => {
    const { repository } = await createRepository();
    const created = await repository.create(draft, 100, startsOn);

    const weekend = await repository.update(
      created.id,
      { ...draft, scheduledDays: [0, 6] },
      '2025-01-05' as DateOnly,
    );
    expect(weekend.schedulePeriods).toEqual([
      { effectiveFrom: startsOn, scheduledDays: [1, 2, 3, 4, 5] },
      { effectiveFrom: '2025-01-05', scheduledDays: [0, 6] },
    ]);

    const daily = await repository.update(
      created.id,
      { ...draft, scheduledDays: [0, 1, 2, 3, 4, 5, 6] },
      '2025-01-03' as DateOnly,
    );
    expect(daily.schedulePeriods).toEqual([
      { effectiveFrom: startsOn, scheduledDays: [1, 2, 3, 4, 5] },
      { effectiveFrom: '2025-01-03', scheduledDays: [0, 1, 2, 3, 4, 5, 6] },
    ]);

    const sameSchedule = await repository.update(
      created.id,
      { ...draft, title: 'Read more', scheduledDays: [0, 1, 2, 3, 4, 5, 6] },
      '2025-01-03' as DateOnly,
    );
    expect(sameSchedule.schedulePeriods).toEqual(daily.schedulePeriods);
  });

  it('toggles completion rows transactionally and preserves date-only strings', async () => {
    const { database, repository } = await createRepository();
    const habit = await repository.create(draft, 100, startsOn);
    const date = '2026-12-31' as DateOnly;

    await repository.toggleCompletion(habit.id, date, 200);
    expect(await repository.listCompletions(habit.id)).toEqual([
      { habitId: habit.id, date, completedAt: 200 },
    ]);
    expect(
      await database.getFirstAsync<{ date: string }>(
        'SELECT date FROM habit_completions WHERE habit_id = ?',
        habit.id,
      ),
    ).toEqual({ date: '2026-12-31' });

    await repository.toggleCompletion(habit.id, date, 300);
    expect(await repository.listCompletions(habit.id)).toEqual([]);
  });

  it('stores, updates, and validates per-habit reminder times in SQLite', async () => {
    const { database, repository } = await createRepository();
    const timedDraft: HabitDraft = { ...draft, reminderTime: { hour: 8, minute: 15 } };
    const created = await repository.create(timedDraft, 100, startsOn);
    expect(created.reminderTime).toEqual({ hour: 8, minute: 15 });

    const updated = await repository.update(
      created.id,
      { ...timedDraft, reminderTime: { hour: 9, minute: 30 } },
      startsOn,
    );
    expect(updated.reminderTime).toEqual({ hour: 9, minute: 30 });

    await repository.updateReminderTime(created.id, { hour: 10, minute: 45 });
    expect((await repository.listAll())[0]?.reminderTime).toEqual({ hour: 10, minute: 45 });
    await repository.updateReminderTime(created.id, null);
    expect((await repository.listAll())[0]?.reminderTime).toBeNull();
    await repository.updateReminderTime(created.id, { hour: 10, minute: 45 });

    await expect(
      database.runAsync('UPDATE habits SET reminder_hour = NULL WHERE id = ?', created.id),
    ).rejects.toThrow();
    expect(await repository.listAll()).toEqual([{ ...updated, reminderTime: { hour: 10, minute: 45 } }]);
  });

  it('rolls back a transaction when a later statement violates a constraint', async () => {
    const { database, repository } = await createRepository();
    const habit = await repository.create(draft, 100, startsOn);

    await expect(
      database.withExclusiveTransactionAsync(async (transaction) => {
        await transaction.runAsync(
          'INSERT INTO habit_completions (habit_id, date, completed_at) VALUES (?, ?, ?)',
          habit.id,
          '2026-02-28',
          200,
        );
        await transaction.runAsync(
          'INSERT INTO habit_completions (habit_id, date, completed_at) VALUES (?, ?, ?)',
          habit.id,
          'not-a-date',
          300,
        );
      }),
    ).rejects.toThrow();

    expect(await repository.listCompletions(habit.id)).toEqual([]);
  });

  it('migrates a single time of day without losing counted progress and saves multiple selections', async () => {
    const { database, repository } = await createRepository();
    const created = await repository.create({ ...draft, dailyTarget: 2 }, 100, startsOn);
    await repository.adjustProgress(created.id, startsOn, 1, 200);
    await database.execAsync(`
      ALTER TABLE habits ADD COLUMN time_of_day TEXT NOT NULL DEFAULT 'evening';
      ALTER TABLE habits DROP COLUMN time_of_day_mask;
      PRAGMA user_version = 11;
    `);

    const upgraded = await SQLiteHabitRepository.create(database.asExpoDatabase());
    expect(await upgraded.listAll()).toEqual([created]);
    expect(await upgraded.listProgress(created.id)).toEqual([
      { habitId: created.id, date: startsOn, completedAt: 200, quantity: 1, target: 2 },
    ]);

    const timesOfDay = ['morning', 'evening'] as const;
    await upgraded.update(created.id, { ...draft, timesOfDay }, startsOn);
    const reopened = await SQLiteHabitRepository.create(database.asExpoDatabase());
    expect(await reopened.listAll()).toEqual([{ ...created, timesOfDay }]);
  });

  it('caps new targets at 50 while preserving higher targets and their historical progress', async () => {
    const { database, repository } = await createRepository();
    await expect(repository.create({ ...draft, dailyTarget: 51 }, 100, startsOn)).rejects.toThrow(
      'Choose a valid daily target.',
    );
    const habit = await repository.create({ ...draft, dailyTarget: 50 }, 100, startsOn);
    await database.runAsync('UPDATE habit_targets SET target = 60 WHERE habit_id = ?', habit.id);
    await database.runAsync(
      'INSERT INTO habit_completions (habit_id, date, completed_at, quantity) VALUES (?, ?, ?, ?)',
      habit.id,
      startsOn,
      200,
      60,
    );
    const nextDay = '2025-01-02' as DateOnly;
    await expect(repository.update(habit.id, { ...draft, dailyTarget: 51 }, nextDay)).rejects.toThrow(
      'Choose a valid daily target.',
    );
    const updated = await repository.update(habit.id, { ...draft, dailyTarget: 50 }, nextDay);
    expect(updated.targetPeriods).toEqual([
      { effectiveFrom: startsOn, target: 60 },
      { effectiveFrom: nextDay, target: 50 },
    ]);
    expect(await repository.listCompletions(habit.id)).toEqual([
      { habitId: habit.id, date: startsOn, completedAt: 200 },
    ]);
  });

  it('re-runs the current migration without dropping existing data', async () => {
    const { database, repository } = await createRepository();
    const created = await repository.create(draft, 100, startsOn);
    await repository.toggleCompletion(created.id, '2024-02-29' as DateOnly, 200);

    const reopenedRepository = await SQLiteHabitRepository.create(database.asExpoDatabase());

    expect(await reopenedRepository.listAll()).toEqual([created]);
    expect(await reopenedRepository.listCompletions(created.id)).toEqual([
      { habitId: created.id, date: '2024-02-29', completedAt: 200 },
    ]);
    expect(await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 12,
    });
  });

  it('preserves reminders and language settings alongside habits', async () => {
    const { database, repository } = await createRepository();
    const settings = new SQLiteReminderPreferencesRepository(database.asExpoDatabase());
    const languages = new SQLiteLanguagePreferenceRepository(database.asExpoDatabase());

    expect(await settings.get()).toEqual(DEFAULT_REMINDER_PREFERENCES);
    expect(await languages.get()).toBeNull();
    await settings.save({ enabled: true, hour: 7, minute: 30, notificationId: 'daily-1' });
    await languages.save('hr');

    await SQLiteHabitRepository.create(database.asExpoDatabase());

    expect(await settings.get()).toEqual({
      enabled: true,
      hour: 7,
      minute: 30,
      notificationId: 'daily-1',
    });
    expect(await languages.get()).toBe('hr');
    expect(await repository.listAll()).toEqual([]);
  });

  it('adds a system-default theme preference to existing version 9 databases', async () => {
    const database = new SQLiteEngineDatabase();
    databases.push(database);
    await database.execAsync(`
      CREATE TABLE habits (id INTEGER PRIMARY KEY, inactive_from TEXT, time_of_day TEXT DEFAULT 'anytime');
      CREATE TABLE habit_schedules (habit_id INTEGER, effective_from TEXT, weekday_mask INTEGER);
      CREATE TABLE habit_completions (habit_id INTEGER, date TEXT, completed_at INTEGER);
      CREATE TABLE app_settings (id INTEGER PRIMARY KEY, language TEXT);
      INSERT INTO app_settings (id, language) VALUES (1, 'fr');
      PRAGMA user_version = 9;
    `);

    await migrateDatabase(database.asExpoDatabase());
    const themes = new SQLiteThemePreferenceRepository(database.asExpoDatabase());

    expect(await themes.get()).toBe('system');
    await themes.save('dark');
    expect(await themes.get()).toBe('dark');
    expect(await new SQLiteLanguagePreferenceRepository(database.asExpoDatabase()).get()).toBe('fr');
    expect(await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 12,
    });
  });

  it('purges previously deleted habits and all their history during migration', async () => {
    const database = new SQLiteEngineDatabase();
    databases.push(database);
    await database.execAsync(`
      CREATE TABLE habits (id INTEGER PRIMARY KEY, inactive_from TEXT, time_of_day TEXT DEFAULT 'anytime');
      CREATE TABLE habit_schedules (
        habit_id INTEGER NOT NULL,
        effective_from TEXT NOT NULL,
        weekday_mask INTEGER NOT NULL,
        PRIMARY KEY (habit_id, effective_from)
      );
      CREATE TABLE habit_completions (
        habit_id INTEGER NOT NULL,
        date TEXT NOT NULL,
        completed_at INTEGER NOT NULL,
        PRIMARY KEY (habit_id, date)
      );
      CREATE TABLE app_settings (id INTEGER PRIMARY KEY, language TEXT);
      INSERT INTO habits (id, inactive_from) VALUES (1, NULL), (2, '2026-12-10');
      INSERT INTO habit_schedules (habit_id, effective_from, weekday_mask)
      VALUES (1, '2026-12-01', 127), (2, '2026-12-01', 127);
      INSERT INTO habit_completions (habit_id, date, completed_at)
      VALUES (1, '2026-12-09', 100), (2, '2026-12-09', 200);
      PRAGMA user_version = 8;
    `);

    await migrateDatabase(database.asExpoDatabase());

    expect(await database.getAllAsync<{ id: number }>('SELECT id FROM habits')).toEqual([{ id: 1 }]);
    expect(await database.getAllAsync<{ habit_id: number }>('SELECT habit_id FROM habit_schedules')).toEqual([
      { habit_id: 1 },
    ]);
    expect(
      await database.getAllAsync<{ habit_id: number }>('SELECT habit_id FROM habit_completions'),
    ).toEqual([{ habit_id: 1 }]);
    expect(await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 12,
    });
  });

  it('migrates the current pre-release schema without losing history or settings', async () => {
    const database = new SQLiteEngineDatabase();
    databases.push(database);
    await database.execAsync(`
      CREATE TABLE habits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        emoji TEXT NOT NULL,
        color_hex TEXT NOT NULL,
        time_of_day TEXT NOT NULL,
        frequency TEXT NOT NULL,
        scheduled_days TEXT NOT NULL,
        starts_on TEXT NOT NULL,
        inactive_from TEXT,
        created_at INTEGER NOT NULL,
        archived_at INTEGER
      );
      CREATE TABLE habit_completions (
        habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        completed_at INTEGER NOT NULL,
        PRIMARY KEY (habit_id, date)
      );
      CREATE TABLE reminder_preferences (
        id INTEGER PRIMARY KEY,
        enabled INTEGER NOT NULL,
        hour INTEGER NOT NULL,
        minute INTEGER NOT NULL,
        notification_id TEXT
      );
      CREATE TABLE app_settings (
        id INTEGER PRIMARY KEY,
        language TEXT
      );
      INSERT INTO habits
        (id, title, emoji, color_hex, time_of_day, frequency, scheduled_days, starts_on, inactive_from, created_at)
      VALUES (1, 'Read', '📖', '#10B981', 'evening', 'daily', '1,3,5', '2026-12-01', NULL, 100);
      INSERT INTO habit_completions (habit_id, date, completed_at) VALUES (1, '2026-12-04', 200);
      INSERT INTO reminder_preferences (id, enabled, hour, minute, notification_id)
      VALUES (1, 1, 7, 30, 'daily-1');
      INSERT INTO app_settings (id, language) VALUES (1, 'fr');
      PRAGMA user_version = 6;
    `);

    await migrateDatabase(database.asExpoDatabase());
    const repository = await SQLiteHabitRepository.create(database.asExpoDatabase());
    const habits = await repository.listAll();

    expect(habits).toEqual([
      expect.objectContaining({
        id: 1,
        startsOn: '2026-12-01',
        inactiveFrom: null,
        schedulePeriods: [{ effectiveFrom: '2026-12-01', scheduledDays: [1, 3, 5] }],
      }),
    ]);
    expect(await repository.listCompletions(1)).toEqual([
      { habitId: 1, date: '2026-12-04', completedAt: 200 },
    ]);
    expect(await database.getAllAsync<{ name: string }>('PRAGMA table_info(habits)')).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'frequency' }),
        expect.objectContaining({ name: 'scheduled_days' }),
        expect.objectContaining({ name: 'archived_at' }),
      ]),
    );
    expect(await new SQLiteReminderPreferencesRepository(database.asExpoDatabase()).get()).toEqual({
      enabled: true,
      hour: 7,
      minute: 30,
      notificationId: 'daily-1',
    });
    expect(await new SQLiteLanguagePreferenceRepository(database.asExpoDatabase()).get()).toBe('fr');
    expect(await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 12,
    });
  });

  it('adds optional reminder columns to the current schedule-history schema', async () => {
    const database = new SQLiteEngineDatabase();
    databases.push(database);
    await database.execAsync(`
      CREATE TABLE habits (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        emoji TEXT NOT NULL,
        color_hex TEXT NOT NULL,
        time_of_day TEXT NOT NULL,
        starts_on TEXT NOT NULL,
        inactive_from TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE habit_schedules (
        habit_id INTEGER NOT NULL,
        effective_from TEXT NOT NULL,
        weekday_mask INTEGER NOT NULL,
        PRIMARY KEY (habit_id, effective_from)
      );
      CREATE TABLE habit_completions (
        habit_id INTEGER NOT NULL,
        date TEXT NOT NULL,
        completed_at INTEGER NOT NULL,
        PRIMARY KEY (habit_id, date)
      );
      CREATE TABLE app_settings (id INTEGER PRIMARY KEY, language TEXT);
      INSERT INTO habits
        (id, title, description, emoji, color_hex, time_of_day, starts_on, created_at)
      VALUES (1, 'Read', '', '📖', '#10B981', 'evening', '2026-12-01', 100);
      INSERT INTO habit_schedules (habit_id, effective_from, weekday_mask)
      VALUES (1, '2026-12-01', 62);
      PRAGMA user_version = 7;
    `);

    await migrateDatabase(database.asExpoDatabase());
    const repository = await SQLiteHabitRepository.create(database.asExpoDatabase());

    expect(await repository.listAll()).toEqual([expect.objectContaining({ id: 1, reminderTime: null })]);
    expect(await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 12,
    });
  });

  it('enforces schema constraints on actual writes', async () => {
    const { repository } = await createRepository();

    await expect(repository.create({ ...draft, title: '   ' }, 100, startsOn)).rejects.toThrow();
    await expect(repository.create({ ...draft, colorHex: 'green' }, 100, startsOn)).rejects.toThrow();
    expect(await repository.listAll()).toEqual([]);
  });
});
