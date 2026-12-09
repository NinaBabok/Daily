import { describe, expect, it, jest } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { DateOnly, HabitDraft } from '../domain/types';
import { SQLiteHabitRepository } from './SQLiteHabitRepository';
import { migrateDatabase } from './migrations';

const draft: HabitDraft = {
  title: 'Read',
  description: 'Ten pages',
  emoji: '📖',
  colorHex: '#10B981',
  timeOfDay: 'evening',
  frequency: 'weekdays',
};

const habitRow = {
  id: 4,
  title: 'Read',
  description: 'Ten pages',
  emoji: '📖',
  color_hex: '#10B981',
  time_of_day: 'evening' as const,
  frequency: 'weekdays' as const,
  created_at: 123,
  archived_at: null,
};

type GetFirst = (query: string, ...params: unknown[]) => Promise<unknown>;
type GetAll = (query: string, ...params: unknown[]) => Promise<unknown[]>;
type Run = (query: string, ...params: unknown[]) => Promise<{ lastInsertRowId: number; changes: number }>;
type Exec = (query: string) => Promise<void>;

interface FakeTransaction {
  getFirstAsync: jest.Mock<GetFirst>;
  runAsync: jest.Mock<Run>;
  execAsync: jest.Mock<Exec>;
}

interface FakeDatabase extends FakeTransaction {
  getAllAsync: jest.Mock<GetAll>;
  withExclusiveTransactionAsync: jest.Mock<
    (callback: (transaction: FakeTransaction) => Promise<void>) => Promise<void>
  >;
}

const makeDatabase = (
  getFirstAsync = jest.fn<GetFirst>().mockResolvedValue({ user_version: 3 }),
): FakeDatabase => ({
  getFirstAsync,
  getAllAsync: jest.fn<GetAll>().mockResolvedValue([]),
  runAsync: jest.fn<Run>().mockResolvedValue({ lastInsertRowId: 0, changes: 0 }),
  execAsync: jest.fn<Exec>().mockResolvedValue(undefined),
  withExclusiveTransactionAsync: jest.fn<FakeDatabase['withExclusiveTransactionAsync']>(),
});

const asSQLiteDatabase = (database: FakeDatabase): SQLiteDatabase => database as unknown as SQLiteDatabase;

describe('SQLite habit persistence', () => {
  it('creates versioned tables with a transaction and preserves non-destructive schema setup', async () => {
    const getFirstAsync = jest.fn<GetFirst>().mockResolvedValue({ user_version: 0 });
    const transaction: FakeTransaction = {
      getFirstAsync: jest.fn<GetFirst>().mockResolvedValue(null),
      runAsync: jest.fn<Run>().mockResolvedValue({ lastInsertRowId: 0, changes: 0 }),
      execAsync: jest.fn<Exec>().mockResolvedValue(undefined),
    };
    const database = makeDatabase(getFirstAsync);
    database.withExclusiveTransactionAsync = jest.fn(async (callback) => callback(transaction));

    await migrateDatabase(asSQLiteDatabase(database));

    expect(database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    const schema = transaction.execAsync.mock.calls.map(([sql]) => sql).join('\n');
    expect(schema).toContain('CREATE TABLE habits');
    expect(schema).toContain('CREATE TABLE habit_completions');
    expect(schema).toContain('CREATE TABLE reminder_preferences');
    expect(schema).toContain('PRAGMA user_version = 3');
    expect(schema).toContain('CREATE TABLE app_settings');
    expect(schema).not.toContain('DROP TABLE');
  });

  it('maps database columns to the domain habit shape', async () => {
    const database = makeDatabase();
    database.getAllAsync.mockResolvedValue([habitRow]);
    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));

    await expect(repository.listActive()).resolves.toEqual([
      {
        id: 4,
        title: 'Read',
        description: 'Ten pages',
        emoji: '📖',
        colorHex: '#10B981',
        timeOfDay: 'evening',
        frequency: 'weekdays',
        createdAt: 123,
        archivedAt: null,
      },
    ]);
  });

  it('toggles a completion inside an exclusive transaction', async () => {
    const transaction: FakeTransaction = {
      getFirstAsync: jest.fn<GetFirst>().mockResolvedValue(null),
      runAsync: jest.fn<Run>().mockResolvedValue({ lastInsertRowId: 0, changes: 1 }),
      execAsync: jest.fn<Exec>().mockResolvedValue(undefined),
    };
    const database = makeDatabase();
    database.withExclusiveTransactionAsync = jest.fn(async (callback) => callback(transaction));
    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));

    await repository.toggleCompletion(4, '2025-12-08' as DateOnly, 456);

    expect(database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(transaction.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO habit_completions'),
      4,
      '2025-12-08',
      456,
    );
  });

  it('persists normalized draft values and maps the inserted row', async () => {
    const getFirstAsync = jest
      .fn<GetFirst>()
      .mockResolvedValueOnce({ user_version: 3 })
      .mockResolvedValueOnce(habitRow);
    const database = makeDatabase(getFirstAsync);
    database.runAsync.mockResolvedValue({ lastInsertRowId: 4, changes: 1 });
    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));

    await expect(repository.create(draft, 123)).resolves.toMatchObject({ id: 4, title: 'Read' });
    expect(database.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO habits'),
      'Read',
      'Ten pages',
      '📖',
      '#10B981',
      'evening',
      'weekdays',
      123,
    );
  });
});
