import { describe, expect, it } from '@jest/globals';
import { addDays, dateOnlyFromLocalDate, parseDateOnly } from './date';
import {
  calculateAllHabitsStreaks,
  calculateStreaks,
  filterHabits,
  getScheduledDaysOn,
  isScheduledOn,
  toggleCompletionDate,
  validateHabitDraft,
} from './rules';
import type { DateOnly, Habit, HabitDraft, HabitSchedulePeriod, Weekday } from './types';

const date = (value: string): DateOnly => {
  const parsed = parseDateOnly(value);
  if (!parsed) {
    throw new Error(`Invalid test date: ${value}`);
  }
  return parsed;
};

const schedule = (
  scheduledDays: readonly Weekday[],
  effectiveFrom: DateOnly = date('2025-12-01'),
): readonly HabitSchedulePeriod[] => [{ effectiveFrom, scheduledDays }];

const draft: HabitDraft = {
  title: ' Read ',
  description: '  A little  ',
  emoji: '📖',
  colorHex: '#10b981',
  timeOfDay: 'anytime',
  scheduledDays: [0, 1, 2, 3, 4, 5, 6],
  reminderTime: null,
};

const habit = (id: number, timeOfDay: Habit['timeOfDay']): Habit => ({
  id,
  title: `Habit ${id}`,
  description: '',
  emoji: '✨',
  colorHex: '#10B981',
  timeOfDay,
  reminderTime: null,
  schedulePeriods: [{ effectiveFrom: date('2025-12-01'), scheduledDays: [0, 1, 2, 3, 4, 5, 6] }],
  startsOn: date('2025-12-01'),
  inactiveFrom: null,
  createdAt: 0,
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
  it('requires at least one valid, unique scheduled day', () => {
    expect(validateHabitDraft({ ...draft, scheduledDays: [] })).toMatchObject({
      valid: false,
      errors: { scheduledDays: 'Choose at least one valid day.' },
    });
    expect(validateHabitDraft({ ...draft, scheduledDays: [1, 1] })).toMatchObject({
      valid: false,
      errors: { scheduledDays: 'Choose at least one valid day.' },
    });
  });

  it('accepts reminders only when their local time is valid', () => {
    expect(validateHabitDraft({ ...draft, reminderTime: { hour: 23, minute: 59 } }).valid).toBe(true);
    expect(validateHabitDraft({ ...draft, reminderTime: { hour: 24, minute: 0 } })).toMatchObject({
      valid: false,
      errors: { reminderTime: 'Choose a valid reminder time.' },
    });
  });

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

  it('honors arbitrary selected weekdays', () => {
    const mondayWednesdayFriday = [1, 3, 5] as const;
    const history = schedule(mondayWednesdayFriday);
    const startsOn = date('2025-12-01');
    expect(isScheduledOn(history, date('2025-12-05'), startsOn)).toBe(true); // Friday
    expect(isScheduledOn(history, date('2025-12-06'), startsOn)).toBe(false); // Saturday
    expect(isScheduledOn(history, date('2025-12-08'), startsOn)).toBe(true); // Monday
  });

  it('does not schedule habits before their start date', () => {
    const startsOn = date('2025-12-08');
    const history = schedule([0, 1, 2, 3, 4, 5, 6], startsOn);

    expect(isScheduledOn(history, date('2025-12-07'), startsOn)).toBe(false);
    expect(isScheduledOn(history, startsOn, startsOn)).toBe(true);
  });

  it('does not schedule habits on or after their inactive date', () => {
    const startsOn = date('2025-12-08');
    const inactiveFrom = date('2025-12-10');
    const history = schedule([0, 1, 2, 3, 4, 5, 6], startsOn);

    expect(isScheduledOn(history, date('2025-12-09'), startsOn, inactiveFrom)).toBe(true);
    expect(isScheduledOn(history, inactiveFrom, startsOn, inactiveFrom)).toBe(false);
    expect(toggleCompletionDate([], inactiveFrom, inactiveFrom, history, startsOn, inactiveFrom)).toEqual([]);
  });

  it('uses the frequency period that applies to the selected date', () => {
    const history: readonly HabitSchedulePeriod[] = [
      { effectiveFrom: date('2025-12-01'), scheduledDays: [1, 2, 3, 4, 5] },
      { effectiveFrom: date('2025-12-06'), scheduledDays: [0, 6] },
    ];

    expect(getScheduledDaysOn(history, date('2025-12-05'))).toEqual([1, 2, 3, 4, 5]);
    expect(getScheduledDaysOn(history, date('2025-12-06'))).toEqual([0, 6]);
    expect(getScheduledDaysOn(history, date('2025-12-08'))).toEqual([0, 6]);
  });

  it('calculates streaks using each historical frequency period', () => {
    const history: readonly HabitSchedulePeriod[] = [
      { effectiveFrom: date('2025-12-01'), scheduledDays: [1, 2, 3, 4, 5] },
      { effectiveFrom: date('2025-12-06'), scheduledDays: [0, 6] },
    ];
    const completions = ['2025-12-05', '2025-12-06', '2025-12-07'].map(date);

    expect(
      calculateStreaks(history, completions, date('2025-12-07'), date('2025-12-07'), date('2025-12-01')),
    ).toEqual({ current: 3, best: 3 });
  });

  it('shows anytime habits in every time-of-day filter', () => {
    const habits = [habit(1, 'morning'), habit(2, 'evening'), habit(3, 'anytime')];
    expect(filterHabits(habits, 'all').map(({ id }) => id)).toEqual([1, 2, 3]);
    expect(filterHabits(habits, 'morning').map(({ id }) => id)).toEqual([1, 3]);
    expect(filterHabits(habits, 'afternoon').map(({ id }) => id)).toEqual([3]);
    expect(filterHabits(habits, 'evening').map(({ id }) => id)).toEqual([2, 3]);
  });
});

describe('completion and streak rules', () => {
  it('skips days with no scheduled habits without extending or breaking the all-habits streak', () => {
    const weekdayHabit: Habit = {
      ...habit(1, 'anytime'),
      schedulePeriods: [schedule([1, 2, 3, 4, 5])[0]!],
    };
    const completedDates = [
      '2025-12-01',
      '2025-12-02',
      '2025-12-03',
      '2025-12-04',
      '2025-12-05',
      '2025-12-08',
      '2025-12-09',
      '2025-12-10',
      '2025-12-11',
      '2025-12-12',
    ].map(date);

    expect(
      calculateAllHabitsStreaks(
        [weekdayHabit],
        new Map([[weekdayHabit.id, completedDates]]),
        date('2025-12-14'),
      ),
    ).toEqual({ current: 10, best: 10 });
  });

  it('breaks the current streak on a missed past day, but not while today is still open', () => {
    const firstHabit = habit(1, 'anytime');
    const secondHabit = habit(2, 'anytime');

    expect(
      calculateAllHabitsStreaks(
        [firstHabit, secondHabit],
        new Map([
          [firstHabit.id, ['2025-12-01', '2025-12-02', '2025-12-04'].map(date)],
          [secondHabit.id, ['2025-12-01', '2025-12-02', '2025-12-03', '2025-12-04', '2025-12-05'].map(date)],
        ]),
        date('2025-12-05'),
      ),
    ).toEqual({ current: 1, best: 2 });
  });

  it('prevents future and unscheduled completions and toggles valid dates idempotently', () => {
    const today = date('2025-12-08'); // Monday
    const initial = [date('2025-12-05')];
    const weekdays = schedule([1, 2, 3, 4, 5]);
    const everyDay = schedule([0, 1, 2, 3, 4, 5, 6]);
    const startsOn = date('2025-12-01');
    expect(toggleCompletionDate(initial, date('2025-12-09'), today, everyDay, startsOn)).toEqual(initial);
    expect(toggleCompletionDate(initial, date('2025-12-06'), today, weekdays, startsOn)).toEqual(initial);
    expect(toggleCompletionDate(initial, today, today, everyDay, startsOn)).toEqual([
      date('2025-12-05'),
      today,
    ]);
    expect(toggleCompletionDate([...initial, today], today, today, everyDay, startsOn)).toEqual(initial);
  });

  it('does not allow toggling a completion before the habit starts', () => {
    const completionDates = [date('2025-12-08')];

    expect(
      toggleCompletionDate(
        completionDates,
        date('2025-12-07'),
        date('2025-12-10'),
        schedule([0, 1, 2, 3, 4, 5, 6], date('2025-12-08')),
        date('2025-12-08'),
      ),
    ).toEqual(completionDates);
  });

  it('computes a daily streak as of today and ends a broken run', () => {
    const dates = ['2025-12-03', '2025-12-04', '2025-12-05'].map(date);
    expect(
      calculateStreaks(
        schedule([0, 1, 2, 3, 4, 5, 6]),
        dates,
        date('2025-12-08'),
        date('2025-12-08'),
        date('2025-12-01'),
      ),
    ).toEqual({ current: 0, best: 3 });
  });

  it('keeps yesterday as the current daily streak while today is still pending', () => {
    expect(
      calculateStreaks(
        schedule([0, 1, 2, 3, 4, 5, 6]),
        [date('2025-12-07')],
        date('2025-12-08'),
        date('2025-12-08'),
        date('2025-12-01'),
      ),
    ).toEqual({
      current: 1,
      best: 1,
    });
  });

  it('counts only selected days in schedule streaks', () => {
    const dates = ['2025-12-04', '2025-12-05', '2025-12-08'].map(date);
    expect(
      calculateStreaks(
        schedule([1, 2, 3, 4, 5]),
        dates,
        date('2025-12-08'),
        date('2025-12-08'),
        date('2025-12-01'),
      ),
    ).toEqual({ current: 3, best: 3 });
  });

  it('carries a current weekday streak across an unscheduled weekend', () => {
    const dates = ['2025-12-04', '2025-12-05'].map(date);
    expect(
      calculateStreaks(
        schedule([1, 2, 3, 4, 5]),
        dates,
        date('2025-12-06'),
        date('2025-12-06'),
        date('2025-12-01'),
      ),
    ).toEqual({ current: 2, best: 2 });
  });

  it('carries a historical weekday streak across an unscheduled reference day', () => {
    const dates = ['2025-12-04', '2025-12-05'].map(date);
    expect(
      calculateStreaks(
        schedule([1, 2, 3, 4, 5]),
        dates,
        date('2025-12-06'),
        date('2025-12-08'),
        date('2025-12-01'),
      ),
    ).toEqual({ current: 2, best: 2 });
  });

  it('ends a historical streak when its scheduled reference day was missed', () => {
    const dates = ['2025-12-04', '2025-12-05'].map(date);
    expect(
      calculateStreaks(
        schedule([1, 2, 3, 4, 5]),
        dates,
        date('2025-12-08'),
        date('2025-12-10'),
        date('2025-12-01'),
      ),
    ).toEqual({ current: 0, best: 2 });
  });

  it('ignores future completion records when calculating historical best streak', () => {
    const dates = ['2025-12-01', '2025-12-02', '2025-12-03', '2025-12-10'].map(date);
    expect(
      calculateStreaks(
        schedule([0, 1, 2, 3, 4, 5, 6]),
        dates,
        date('2025-12-03'),
        date('2025-12-10'),
        date('2025-12-01'),
      ),
    ).toEqual({ current: 3, best: 3 });
  });

  it('starts streak calculations on the habit start date', () => {
    const startsOn = date('2025-12-08');
    const dates = ['2025-12-06', '2025-12-07', '2025-12-08'].map(date);

    expect(
      calculateStreaks(
        schedule([0, 1, 2, 3, 4, 5, 6], startsOn),
        dates,
        date('2025-12-08'),
        date('2025-12-10'),
        startsOn,
      ),
    ).toEqual({ current: 1, best: 1 });
    expect(
      calculateStreaks(
        schedule([0, 1, 2, 3, 4, 5, 6], startsOn),
        dates,
        date('2025-12-07'),
        date('2025-12-10'),
        startsOn,
      ),
    ).toEqual({ current: 0, best: 0 });
  });

  it('preserves best streak history but ends the current streak on the inactive date', () => {
    const startsOn = date('2025-12-08');
    const inactiveFrom = date('2025-12-10');
    const completions = ['2025-12-08', '2025-12-09', '2025-12-10'].map(date);

    expect(
      calculateStreaks(
        schedule([0, 1, 2, 3, 4, 5, 6], startsOn),
        completions,
        inactiveFrom,
        inactiveFrom,
        startsOn,
        inactiveFrom,
      ),
    ).toEqual({ current: 0, best: 2 });
  });

  it('does not search for a prior scheduled day before the habit starts', () => {
    const startsOn = date('2025-12-10'); // Wednesday

    expect(calculateStreaks(schedule([1], startsOn), [], startsOn, startsOn, startsOn)).toEqual({
      current: 0,
      best: 0,
    });
    const mondayStart = date('2025-12-08');
    expect(calculateStreaks(schedule([1], mondayStart), [], mondayStart, mondayStart, mondayStart)).toEqual({
      current: 0,
      best: 0,
    });
  });

  it('stops walking backward when a current streak reaches the start date', () => {
    const startsOn = date('2025-12-08'); // Monday
    const completions = [startsOn, date('2025-12-10')];

    expect(
      calculateStreaks(
        schedule([1, 3], startsOn),
        completions,
        date('2025-12-10'),
        date('2025-12-10'),
        startsOn,
      ),
    ).toEqual({ current: 2, best: 2 });
  });
});
