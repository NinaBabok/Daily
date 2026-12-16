import type { SQLiteDatabase } from 'expo-sqlite';

import { compareDateOnly, parseDateOnly } from '../domain/date';
import type {
  DateOnly,
  Habit,
  HabitCompletion,
  HabitDraft,
  HabitReminderTime,
  HabitSchedulePeriod,
  HabitTimeOfDay,
  Weekday,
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
  reminder_hour: number | null;
  reminder_minute: number | null;
  starts_on: string;
  inactive_from: string | null;
  created_at: number;
}

interface ScheduleRow {
  habit_id: number;
  effective_from: string;
  weekday_mask: number;
}

interface CompletionRow {
  habit_id: number;
  date: string;
  completed_at: number;
}

function decodeWeekdayMask(mask: number): Weekday[] {
  if (!Number.isInteger(mask) || mask < 1 || mask > 127) {
    throw new Error(`Stored habit weekday mask is invalid: ${mask}`);
  }
  return Array.from({ length: 7 }, (_, day) => day as Weekday).filter((day) => (mask & (1 << day)) !== 0);
}

function encodeWeekdayMask(days: readonly Weekday[]): number {
  if (
    days.length === 0 ||
    days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
    new Set(days).size !== days.length
  ) {
    throw new Error('Habit schedule must contain at least one unique weekday.');
  }
  return days.reduce<number>((mask, day) => mask | (1 << day), 0);
}

function mapSchedule(row: ScheduleRow): HabitSchedulePeriod {
  const effectiveFrom = parseDateOnly(row.effective_from);
  if (!effectiveFrom) {
    throw new Error(`Stored habit schedule date is invalid: ${row.effective_from}`);
  }
  return { effectiveFrom, scheduledDays: decodeWeekdayMask(row.weekday_mask) };
}

function mapReminderTime(row: HabitRow): HabitReminderTime | null {
  const { reminder_hour: hour, reminder_minute: minute } = row;
  if (hour === null && minute === null) {
    return null;
  }
  if (
    hour === null ||
    minute === null ||
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour > 23 ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute > 59
  ) {
    throw new Error(`Stored reminder time is invalid for habit ${row.id}.`);
  }
  return { hour, minute };
}

function mapHabit(row: HabitRow, scheduleRows: readonly ScheduleRow[]): Habit {
  const startsOn = parseDateOnly(row.starts_on);
  if (!startsOn) {
    throw new Error(`Stored habit start date is invalid: ${row.starts_on}`);
  }
  const inactiveFrom = row.inactive_from === null ? null : parseDateOnly(row.inactive_from);
  if (row.inactive_from !== null && !inactiveFrom) {
    throw new Error(`Stored habit end date is invalid: ${row.inactive_from}`);
  }
  const schedulePeriods = scheduleRows.map(mapSchedule);
  if (
    schedulePeriods.length === 0 ||
    schedulePeriods[0]?.effectiveFrom !== startsOn ||
    schedulePeriods.some(
      (period, index) =>
        index > 0 && compareDateOnly(period.effectiveFrom, schedulePeriods[index - 1]!.effectiveFrom) <= 0,
    )
  ) {
    throw new Error(`Stored schedule history is invalid for habit ${row.id}.`);
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    emoji: row.emoji,
    colorHex: row.color_hex,
    timeOfDay: row.time_of_day,
    reminderTime: mapReminderTime(row),
    schedulePeriods,
    startsOn,
    inactiveFrom,
    createdAt: row.created_at,
  };
}

export class SQLiteHabitRepository implements HabitRepository {
  private constructor(private readonly database: SQLiteDatabase) {}

  static async create(database: SQLiteDatabase): Promise<SQLiteHabitRepository> {
    await migrateDatabase(database);
    return new SQLiteHabitRepository(database);
  }

  async listAll(): Promise<readonly Habit[]> {
    const [habitRows, scheduleRows] = await Promise.all([
      this.database.getAllAsync<HabitRow>('SELECT * FROM habits ORDER BY created_at DESC, id DESC'),
      this.database.getAllAsync<ScheduleRow>(
        'SELECT habit_id, effective_from, weekday_mask FROM habit_schedules ORDER BY habit_id, effective_from',
      ),
    ]);
    const schedulesByHabit = new Map<number, ScheduleRow[]>();
    for (const schedule of scheduleRows) {
      const schedules = schedulesByHabit.get(schedule.habit_id) ?? [];
      schedules.push(schedule);
      schedulesByHabit.set(schedule.habit_id, schedules);
    }
    return habitRows.map((row) => mapHabit(row, schedulesByHabit.get(row.id) ?? []));
  }

  async create(draft: HabitDraft, createdAt: number, startsOn: DateOnly): Promise<Habit> {
    if (!parseDateOnly(startsOn)) {
      throw new Error('Habit start date is invalid.');
    }
    const weekdayMask = encodeWeekdayMask(draft.scheduledDays);
    let id = 0;
    await this.database.withExclusiveTransactionAsync(async (transaction) => {
      const result = await transaction.runAsync(
        `INSERT INTO habits (
           title, description, emoji, color_hex, time_of_day, reminder_hour, reminder_minute, starts_on, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        draft.title,
        draft.description,
        draft.emoji,
        draft.colorHex,
        draft.timeOfDay,
        draft.reminderTime?.hour ?? null,
        draft.reminderTime?.minute ?? null,
        startsOn,
        createdAt,
      );
      id = result.lastInsertRowId;
      await transaction.runAsync(
        'INSERT INTO habit_schedules (habit_id, effective_from, weekday_mask) VALUES (?, ?, ?)',
        id,
        startsOn,
        weekdayMask,
      );
    });
    return this.getHabitOrThrow(id);
  }

  async update(id: number, draft: HabitDraft, effectiveFrom: DateOnly): Promise<Habit> {
    if (!parseDateOnly(effectiveFrom)) {
      throw new Error('Habit schedule effective date is invalid.');
    }
    const weekdayMask = encodeWeekdayMask(draft.scheduledDays);
    await this.database.withExclusiveTransactionAsync(async (transaction) => {
      const result = await transaction.runAsync(
        `UPDATE habits SET title = ?, description = ?, emoji = ?, color_hex = ?, time_of_day = ?,
         reminder_hour = ?, reminder_minute = ?
         WHERE id = ?`,
        draft.title,
        draft.description,
        draft.emoji,
        draft.colorHex,
        draft.timeOfDay,
        draft.reminderTime?.hour ?? null,
        draft.reminderTime?.minute ?? null,
        id,
      );
      if (result.changes === 0) {
        throw new Error(`Habit ${id} was not found.`);
      }

      const habit = await transaction.getFirstAsync<{ starts_on: string }>(
        'SELECT starts_on FROM habits WHERE id = ?',
        id,
      );
      if (!habit || effectiveFrom < habit.starts_on) {
        throw new Error(`Habit ${id} cannot be updated before its start date.`);
      }
      const currentSchedule = await transaction.getFirstAsync<{ weekday_mask: number }>(
        `SELECT weekday_mask FROM habit_schedules
         WHERE habit_id = ? AND effective_from <= ?
         ORDER BY effective_from DESC LIMIT 1`,
        id,
        effectiveFrom,
      );
      if (!currentSchedule) {
        throw new Error(`Habit ${id} has no schedule for ${effectiveFrom}.`);
      }

      if (currentSchedule.weekday_mask !== weekdayMask) {
        await transaction.runAsync(
          'DELETE FROM habit_schedules WHERE habit_id = ? AND effective_from >= ?',
          id,
          effectiveFrom,
        );
        await transaction.runAsync(
          'INSERT INTO habit_schedules (habit_id, effective_from, weekday_mask) VALUES (?, ?, ?)',
          id,
          effectiveFrom,
          weekdayMask,
        );
      }
    });
    return this.getHabitOrThrow(id);
  }

  async updateReminderTime(id: number, reminderTime: HabitReminderTime | null): Promise<void> {
    if (
      reminderTime !== null &&
      (!Number.isInteger(reminderTime.hour) ||
        reminderTime.hour < 0 ||
        reminderTime.hour > 23 ||
        !Number.isInteger(reminderTime.minute) ||
        reminderTime.minute < 0 ||
        reminderTime.minute > 59)
    ) {
      throw new Error('Habit reminder time is invalid.');
    }

    const result = await this.database.runAsync(
      'UPDATE habits SET reminder_hour = ?, reminder_minute = ? WHERE id = ?',
      reminderTime?.hour ?? null,
      reminderTime?.minute ?? null,
      id,
    );
    if (result.changes === 0) {
      throw new Error(`Habit ${id} was not found.`);
    }
  }

  async delete(id: number): Promise<void> {
    const result = await this.database.runAsync('DELETE FROM habits WHERE id = ?', id);
    if (result.changes === 0) {
      throw new Error(`Habit ${id} was not found.`);
    }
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
    const scheduleRows = await this.database.getAllAsync<ScheduleRow>(
      `SELECT habit_id, effective_from, weekday_mask FROM habit_schedules
       WHERE habit_id = ? ORDER BY effective_from`,
      id,
    );
    return mapHabit(row, scheduleRows);
  }
}
