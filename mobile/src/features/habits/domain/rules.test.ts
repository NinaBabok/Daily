import { describe, expect, it } from '@jest/globals';
import { addDays, dateOnlyFromLocalDate, parseDateOnly } from './date';
import {
  calculateStreaks,
  filterHabits,
  isScheduledDay,
  toggleCompletionDate,
  validateHabitDraft,
} from './rules';
import type { DateOnly, Habit, HabitDraft } from './types';

const date = (value: string): DateOnly => {
  const parsed = parseDateOnly(value);
  if (!parsed) {
    throw new Error(`Invalid test date: ${value}`);
  }
  return parsed;
};

const draft: HabitDraft = {
  title: ' Read ',
  description: '  A little  ',
  emoji: '📖',
  colorHex: '#10b981',
  timeOfDay: 'anytime',
  frequency: 'daily',
};

const habit = (id: number, timeOfDay: Habit['timeOfDay'], archivedAt: number | null = null): Habit => ({
  id,
  title: `Habit ${id}`,
  description: '',
  emoji: '✨',
  colorHex: '#10B981',
  timeOfDay,
  frequency: 'daily',
  createdAt: 0,
  archivedAt,
});

describe('date-only values', () => {
  it('accepts valid leap days and rejects invalid calendar dates', () => {
    expect(parseDateOnly('2024-02-29')).toBe('2024-02-29');
    expect(parseDateOnly('2025-02-29')).toBeNull();
    expect(parseDateOnly('2025-13-01')).toBeNull();
    expect(parseDateOnly('2025-1-01')).toBeNull();
  });

  it('adds calendar days without converting through the local timezone', () => {
    expect(addDays(date('2025-12-31'), 1)).toBe('2026-01-01');
    expect(addDays(date('2024-03-01'), -1)).toBe('2024-02-29');
  });

  it('formats a local calendar date from a Date instance', () => {
    const localDate = new Date(2025, 0, 2, 23, 30);
    expect(dateOnlyFromLocalDate(localDate)).toBe('2025-01-02');
  });
});

describe('habit validation and schedule rules', () => {
  it('normalizes surrounding whitespace for validation without mutating the draft', () => {
    expect(validateHabitDraft(draft)).toEqual({ valid: true, errors: {} });
    expect(draft.title).toBe(' Read ');
  });

  it('rejects blank/oversized titles, long descriptions, and invalid colors', () => {
    const result = validateHabitDraft({
      ...draft,
      title: '   ',
      description: 'x'.repeat(281),
      colorHex: 'green',
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toMatchObject({
      title: 'Enter a habit name.',
      description: 'Use 280 characters or fewer.',
      colorHex: 'Choose a valid color.',
    });
  });

  it('honors weekday and weekend schedules', () => {
    expect(isScheduledDay('weekdays', date('2025-12-05'))).toBe(true); // Friday
    expect(isScheduledDay('weekdays', date('2025-12-06'))).toBe(false); // Saturday
    expect(isScheduledDay('weekends', date('2025-12-07'))).toBe(true); // Sunday
    expect(isScheduledDay('weekends', date('2025-12-08'))).toBe(false); // Monday
    expect(isScheduledDay('daily', date('2025-12-06'))).toBe(true);
  });

  it('filters archived habits and supports each time-of-day filter', () => {
    const habits = [habit(1, 'morning'), habit(2, 'evening'), habit(3, 'morning', 10)];
    expect(filterHabits(habits, 'all').map(({ id }) => id)).toEqual([1, 2]);
    expect(filterHabits(habits, 'morning').map(({ id }) => id)).toEqual([1]);
  });
});

describe('completion and streak rules', () => {
  it('prevents future and unscheduled completions and toggles valid dates idempotently', () => {
    const today = date('2025-12-08'); // Monday
    const initial = [date('2025-12-05')];
    expect(toggleCompletionDate(initial, date('2025-12-09'), today)).toEqual(initial);
    expect(toggleCompletionDate(initial, date('2025-12-06'), today, 'weekdays')).toEqual(initial);
    expect(toggleCompletionDate(initial, today, today)).toEqual([date('2025-12-05'), today]);
    expect(toggleCompletionDate([...initial, today], today, today)).toEqual(initial);
  });

  it('computes a daily streak as of today and ends a broken run', () => {
    const dates = ['2025-12-03', '2025-12-04', '2025-12-05'].map(date);
    expect(calculateStreaks('daily', dates, date('2025-12-08'), date('2025-12-08'))).toEqual({
      current: 0,
      best: 3,
    });
  });

  it('keeps yesterday as the current daily streak while today is still pending', () => {
    expect(calculateStreaks('daily', [date('2025-12-07')], date('2025-12-08'), date('2025-12-08'))).toEqual({
      current: 1,
      best: 1,
    });
  });

  it('counts only scheduled weekdays in weekday streaks', () => {
    const dates = ['2025-12-04', '2025-12-05', '2025-12-08'].map(date);
    expect(calculateStreaks('weekdays', dates, date('2025-12-08'), date('2025-12-08'))).toEqual({
      current: 3,
      best: 3,
    });
  });

  it('carries a current weekday streak across an unscheduled weekend', () => {
    const dates = ['2025-12-04', '2025-12-05'].map(date);
    expect(calculateStreaks('weekdays', dates, date('2025-12-06'), date('2025-12-06'))).toEqual({
      current: 2,
      best: 2,
    });
  });

  it('carries a historical weekday streak across an unscheduled reference day', () => {
    const dates = ['2025-12-04', '2025-12-05'].map(date);
    expect(calculateStreaks('weekdays', dates, date('2025-12-06'), date('2025-12-08'))).toEqual({
      current: 2,
      best: 2,
    });
  });

  it('ends a historical streak when its scheduled reference day was missed', () => {
    const dates = ['2025-12-04', '2025-12-05'].map(date);
    expect(calculateStreaks('weekdays', dates, date('2025-12-08'), date('2025-12-10'))).toEqual({
      current: 0,
      best: 2,
    });
  });

  it('ignores future completion records when calculating historical best streak', () => {
    const dates = ['2025-12-01', '2025-12-02', '2025-12-03', '2025-12-10'].map(date);
    expect(calculateStreaks('daily', dates, date('2025-12-03'), date('2025-12-10'))).toEqual({
      current: 3,
      best: 3,
    });
  });
});
