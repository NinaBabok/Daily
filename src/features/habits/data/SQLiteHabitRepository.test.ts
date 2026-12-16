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
  scheduledDays: [1, 2, 3, 4, 5],
  reminderTime: null,
};

const habitRow = {
  id: 4,
  title: 'Read',
  description: 'Ten pages',
  emoji: '📖',
  color_hex: '#10B981',
  time_of_day: 'evening' as const,
  reminder_hour: null,
  reminder_minute: null,
  starts_on: '2025-12-01',
  inactive_from: null,
  created_at: 123,
};
const scheduleRow = {
  habit_id: 4,
  effective_from: '2025-12-01',
  weekday_mask: 62,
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

const makeDatabase = (version = 10): FakeDatabase => {
  const database = {} as FakeDatabase;
  database.getFirstAsync = jest
    .fn<GetFirst>()
    .mockResolvedValueOnce({ user_version: version })
    .mockResolvedValue({ ...habitRow });
  database.getAllAsync = jest.fn<GetAll>().mockResolvedValue([scheduleRow]);
  database.runAsync = jest.fn<Run>().mockResolvedValue({ lastInsertRowId: 4, changes: 1 });
  database.execAsync = jest.fn<Exec>().mockResolvedValue(undefined);
  database.withExclusiveTransactionAsync = jest.fn(async (callback) => callback(database));
  return database;
};

const asSQLiteDatabase = (database: FakeDatabase): SQLiteDatabase => database as unknown as SQLiteDatabase;

describe('SQLite habit persistence', () => {
  it('creates the current normalized schema without legacy schedule columns', async () => {
    const database = makeDatabase(0);

    await migrateDatabase(asSQLiteDatabase(database));

    const schema = database.execAsync.mock.calls.map(([sql]) => sql).join('\n');
    expect(schema).toContain('CREATE TABLE habits');
    expect(schema).toContain('CREATE TABLE habit_schedules');
    expect(schema).toContain('CREATE TABLE habit_completions');
    expect(schema).toContain('CREATE TABLE reminder_preferences');
    expect(schema).toContain('CREATE TABLE app_settings');
    expect(schema).toContain('PRAGMA user_version = 10');
    expect(schema).not.toContain('frequency TEXT');
    expect(schema).not.toContain('scheduled_days TEXT');
    expect(schema).not.toContain('archived_at');
  });

  it('maps database columns and weekday masks to the domain habit shape', async () => {
    const database = makeDatabase();
    database.getAllAsync.mockResolvedValueOnce([habitRow]).mockResolvedValueOnce([scheduleRow]);
    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));

    await expect(repository.listAll()).resolves.toEqual([
      {
        id: 4,
        title: 'Read',
        description: 'Ten pages',
        emoji: '📖',
        colorHex: '#10B981',
        timeOfDay: 'evening',
        reminderTime: null,
        schedulePeriods: [{ effectiveFrom: '2025-12-01', scheduledDays: [1, 2, 3, 4, 5] }],
        startsOn: '2025-12-01',
        inactiveFrom: null,
        createdAt: 123,
      },
    ]);
  });

  it('toggles a completion inside an exclusive transaction', async () => {
    const database = makeDatabase();
    database.getFirstAsync
      .mockReset()
      .mockResolvedValueOnce({ user_version: 10 })
      .mockResolvedValueOnce(null);
    database.withExclusiveTransactionAsync.mockImplementation(async (callback) => callback(database));

    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));
    await repository.toggleCompletion(4, '2025-12-08' as DateOnly, 456);

    expect(database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(database.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO habit_completions'),
      4,
      '2025-12-08',
      456,
    );
  });

  it('creates a habit and its initial frequency period atomically', async () => {
    const database = makeDatabase();
    database.getFirstAsync
      .mockReset()
      .mockResolvedValueOnce({ user_version: 10 })
      .mockResolvedValueOnce(habitRow);
    database.getAllAsync.mockResolvedValue([scheduleRow]);
    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));

    await repository.create(draft, 123, '2025-12-01' as DateOnly);

    expect(database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(database.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO habit_schedules'),
      4,
      '2025-12-01',
      62,
    );
  });

  it('updates the schedule from its effective date and removes later periods', async () => {
    const database = makeDatabase();
    database.getFirstAsync
      .mockReset()
      .mockResolvedValueOnce({ user_version: 10 })
      .mockResolvedValueOnce({ starts_on: '2025-12-01' })
      .mockResolvedValueOnce({ weekday_mask: 62 })
      .mockResolvedValueOnce(habitRow);
    database.getAllAsync.mockResolvedValue([scheduleRow]);
    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));
    const updatedDraft = { ...draft, scheduledDays: [0, 6] as const };

    await repository.update(4, updatedDraft, '2025-12-10' as DateOnly);

    expect(database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(database.runAsync).toHaveBeenCalledWith(
      'DELETE FROM habit_schedules WHERE habit_id = ? AND effective_from >= ?',
      4,
      '2025-12-10',
    );
    expect(database.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO habit_schedules'),
      4,
      '2025-12-10',
      65,
    );
  });

  it('updates only the per-habit reminder time', async () => {
    const database = makeDatabase();
    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));

    await repository.updateReminderTime(4, { hour: 8, minute: 30 });

    expect(database.runAsync).toHaveBeenCalledWith(
      'UPDATE habits SET reminder_hour = ?, reminder_minute = ? WHERE id = ?',
      8,
      30,
      4,
    );
  });

  it('deletes a habit and relies on foreign-key cascades for its history', async () => {
    const database = makeDatabase();
    const repository = await SQLiteHabitRepository.create(asSQLiteDatabase(database));

    await repository.delete(4);

    expect(database.runAsync).toHaveBeenCalledWith('DELETE FROM habits WHERE id = ?', 4);
  });
});
