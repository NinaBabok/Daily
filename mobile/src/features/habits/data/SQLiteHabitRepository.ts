import type { SQLiteDatabase } from 'expo-sqlite';

import { parseDateOnly } from '../domain/date';
import type {
  DateOnly,
  Habit,
  HabitCompletion,
  HabitDraft,
  HabitFrequency,
  HabitTimeOfDay,
} from '../domain/types';
import type { HabitRepository } from '../application/HabitRepository';
import { migrateDatabase } from './migrations';

interface HabitRow {
  id: number;
  title: string;
  description: string;
  emoji: string;
  color_hex: string;
  time_of_day: HabitTimeOfDay;
  frequency: HabitFrequency;
  created_at: number;
  archived_at: number | null;
}

interface CompletionRow {
  habit_id: number;
  date: string;
  completed_at: number;
}

const mapHabit = (row: HabitRow): Habit => ({
  id: row.id,
  title: row.title,
  description: row.description,
  emoji: row.emoji,
  colorHex: row.color_hex,
  timeOfDay: row.time_of_day,
  frequency: row.frequency,
  createdAt: row.created_at,
  archivedAt: row.archived_at,
});

export class SQLiteHabitRepository implements HabitRepository {
  private constructor(private readonly database: SQLiteDatabase) {}

  static async create(database: SQLiteDatabase): Promise<SQLiteHabitRepository> {
    await migrateDatabase(database);
    await database.execAsync('PRAGMA foreign_keys = ON;');
    return new SQLiteHabitRepository(database);
  }

  async listActive(): Promise<readonly Habit[]> {
    const rows = await this.database.getAllAsync<HabitRow>(
      'SELECT * FROM habits WHERE archived_at IS NULL ORDER BY created_at DESC, id DESC',
    );
    return rows.map(mapHabit);
  }

  async create(draft: HabitDraft, createdAt: number): Promise<Habit> {
    const result = await this.database.runAsync(
      `INSERT INTO habits (title, description, emoji, color_hex, time_of_day, frequency, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      draft.title,
      draft.description,
      draft.emoji,
      draft.colorHex,
      draft.timeOfDay,
      draft.frequency,
      createdAt,
    );
    return this.getHabitOrThrow(result.lastInsertRowId);
  }

  async update(id: number, draft: HabitDraft): Promise<Habit> {
    const result = await this.database.runAsync(
      `UPDATE habits SET title = ?, description = ?, emoji = ?, color_hex = ?,
       time_of_day = ?, frequency = ? WHERE id = ?`,
      draft.title,
      draft.description,
      draft.emoji,
      draft.colorHex,
      draft.timeOfDay,
      draft.frequency,
      id,
    );
    if (result.changes === 0) {
      throw new Error(`Habit ${id} was not found.`);
    }
    return this.getHabitOrThrow(id);
  }

  async delete(id: number): Promise<void> {
    await this.database.runAsync('DELETE FROM habits WHERE id = ?', id);
  }

  async listCompletions(habitId: number): Promise<readonly HabitCompletion[]> {
    const rows = await this.database.getAllAsync<CompletionRow>(
      'SELECT habit_id, date, completed_at FROM habit_completions WHERE habit_id = ? ORDER BY date',
      habitId,
    );
    return rows.map((row) => {
      const date = parseDateOnly(row.date);
      if (!date) {
        throw new Error(`Stored completion date is invalid: ${row.date}`);
      }
      return { habitId: row.habit_id, date, completedAt: row.completed_at };
    });
  }

  async toggleCompletion(habitId: number, date: DateOnly, completedAt: number): Promise<void> {
    await this.database.withExclusiveTransactionAsync(async (transaction) => {
      const existing = await transaction.getFirstAsync<{ habit_id: number }>(
        'SELECT habit_id FROM habit_completions WHERE habit_id = ? AND date = ?',
        habitId,
        date,
      );
      if (existing) {
        await transaction.runAsync(
          'DELETE FROM habit_completions WHERE habit_id = ? AND date = ?',
          habitId,
          date,
        );
      } else {
        await transaction.runAsync(
          'INSERT INTO habit_completions (habit_id, date, completed_at) VALUES (?, ?, ?)',
          habitId,
          date,
          completedAt,
        );
      }
    });
  }

  private async getHabitOrThrow(id: number): Promise<Habit> {
    const row = await this.database.getFirstAsync<HabitRow>('SELECT * FROM habits WHERE id = ?', id);
    if (!row) {
      throw new Error(`Habit ${id} was not found after writing.`);
    }
    return mapHabit(row);
  }
}
