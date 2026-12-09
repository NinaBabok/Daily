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
  frequency: 'weekdays',
};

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
  it('creates, reads, updates, archives, and deletes persisted habits', async () => {
    const { database, repository } = await createRepository();
    const created = await repository.create(draft, 100);
    const other = await repository.create({ ...draft, title: 'Walk' }, 200);

    const updated = await repository.update(created.id, { ...draft, title: 'Read more' });
    expect(updated).toMatchObject({ id: created.id, title: 'Read more', createdAt: 100 });
    await repository.toggleCompletion(created.id, '2026-12-07' as DateOnly, 300);

    await database.runAsync('UPDATE habits SET archived_at = ? WHERE id = ?', 400, other.id);
    expect(await repository.listActive()).toEqual([
      expect.objectContaining({ id: created.id, title: 'Read more' }),
    ]);

    await repository.delete(created.id);
    expect(await repository.listActive()).toEqual([]);
    expect(
      await database.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM habit_completions WHERE habit_id = ?',
        created.id,
      ),
    ).toEqual({ count: 0 });
  });

  it('toggles completion rows transactionally and preserves date-only strings', async () => {
    const { database, repository } = await createRepository();
    const habit = await repository.create(draft, 100);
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
    const habit = await repository.create(draft, 100);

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
    const created = await repository.create(draft, 100);
    await repository.toggleCompletion(created.id, '2024-02-29' as DateOnly, 200);

    const reopenedRepository = await SQLiteHabitRepository.create(database.asExpoDatabase());

    expect(await reopenedRepository.listActive()).toEqual([created]);
    expect(await reopenedRepository.listCompletions(created.id)).toEqual([
      { habitId: created.id, date: '2024-02-29', completedAt: 200 },
    ]);
    expect(await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 3,
    });
  });

  it('persists reminder defaults and updates without losing preferences on re-entry', async () => {
    const { database, repository } = await createRepository();
    const settings = new SQLiteReminderPreferencesRepository(database.asExpoDatabase());

    expect(await settings.get()).toEqual(DEFAULT_REMINDER_PREFERENCES);
    await settings.save({ enabled: true, hour: 7, minute: 30, notificationId: 'daily-1' });
    await SQLiteHabitRepository.create(database.asExpoDatabase());

    expect(await settings.get()).toEqual({
      enabled: true,
      hour: 7,
      minute: 30,
      notificationId: 'daily-1',
    });
    expect(await repository.listActive()).toEqual([]);
  });

  it('persists explicit languages and the System default without disturbing habits', async () => {
    const { database, repository } = await createRepository();
    const settings = new SQLiteLanguagePreferenceRepository(database.asExpoDatabase());
    const habit = await repository.create(draft, 100);

    expect(await settings.get()).toBeNull();
    await settings.save('hr');
    expect(await new SQLiteLanguagePreferenceRepository(database.asExpoDatabase()).get()).toBe('hr');
    await settings.save(null);

    expect(await settings.get()).toBeNull();
    expect(await repository.listActive()).toEqual([habit]);
  });

  it('adds the v3 language setting table to an existing v2 database without deleting data', async () => {
    const database = new SQLiteEngineDatabase();
    databases.push(database);
    await database.execAsync(`
      CREATE TABLE existing_data (value TEXT NOT NULL);
      INSERT INTO existing_data (value) VALUES ('preserved');
      PRAGMA user_version = 2;
    `);

    await migrateDatabase(database.asExpoDatabase());

    expect(await database.getFirstAsync<{ value: string }>('SELECT value FROM existing_data')).toEqual({
      value: 'preserved',
    });
    expect(await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({
      user_version: 3,
    });
    expect(await new SQLiteLanguagePreferenceRepository(database.asExpoDatabase()).get()).toBeNull();
  });

  it('enforces schema constraints on actual writes', async () => {
    const { repository } = await createRepository();

    await expect(repository.create({ ...draft, title: '   ' }, 100)).rejects.toThrow();
    await expect(repository.create({ ...draft, colorHex: 'green' }, 100)).rejects.toThrow();
    expect(await repository.listActive()).toEqual([]);
  });
});
