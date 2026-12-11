import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { afterEach, describe, expect, it } from '@jest/globals';

import type { DateOnly, HabitDraft } from '../domain/types';
import { DEFAULT_REMINDER_PREFERENCES } from '../../reminders/domain/reminderPreferences';
import { SQLiteReminderPreferencesRepository } from '../../reminders/data/SQLiteReminderPreferencesRepository';
import { SQLiteLanguagePreferenceRepository } from '../../settings/data/SQLiteLanguagePreferenceRepository';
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
  timeOfDay: 'evening',
  scheduledDays: [1, 2, 3, 4, 5],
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
  it('creates habits with a start-date schedule and retains history after ending them', async () => {
    const { database, repository } = await createRepository();
    const created = await repository.create(draft, 100, startsOn);
    expect(created.schedulePeriods).toEqual([
      { effectiveFrom: startsOn, scheduledDays: draft.scheduledDays },
    ]);

    await repository.toggleCompletion(created.id, '2025-01-02' as DateOnly, 200);
    await repository.delete(created.id, '2025-01-03' as DateOnly);

    expect(await repository.listAll()).toEqual([
      expect.objectContaining({ id: created.id, inactiveFrom: '2025-01-03' }),
    ]);
    expect(await repository.listCompletions(created.id)).toEqual([
      { habitId: created.id, date: '2025-01-02', completedAt: 200 },
    ]);
    expect(
      await database.getFirstAsync<{ inactive_from: string }>(
        'SELECT inactive_from FROM habits WHERE id = ?',
        created.id,
      ),
    ).toEqual({ inactive_from: '2025-01-03' });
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
      user_version: 7,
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
      user_version: 7,
    });
  });

  it('enforces schema constraints on actual writes', async () => {
    const { repository } = await createRepository();

    await expect(repository.create({ ...draft, title: '   ' }, 100, startsOn)).rejects.toThrow();
    await expect(repository.create({ ...draft, colorHex: 'green' }, 100, startsOn)).rejects.toThrow();
    expect(await repository.listAll()).toEqual([]);
  });
});
