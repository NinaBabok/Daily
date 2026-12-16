import { describe, expect, it } from '@jest/globals';

import { dateOnlyFromLocalDate, parseDateOnly } from './date';
import { buildUpcomingHabitReminderOccurrences } from './reminderSchedule';
import type { Habit, HabitCompletion, HabitSchedulePeriod } from './types';

const date = (value: string) => {
  const parsed = parseDateOnly(value);
  if (!parsed) {
    throw new Error(`Invalid test date: ${value}`);
  }
  return parsed;
};

const habit = (overrides: Partial<Habit> & Pick<Habit, 'id' | 'startsOn' | 'schedulePeriods'>): Habit => ({
  id: overrides.id,
  title: overrides.title ?? `Habit ${overrides.id}`,
  description: '',
  emoji: '✨',
  colorHex: '#6C63FF',
  timeOfDay: 'anytime',
  reminderTime: overrides.reminderTime === undefined ? { hour: 9, minute: 0 } : overrides.reminderTime,
  schedulePeriods: overrides.schedulePeriods,
  startsOn: overrides.startsOn,
  inactiveFrom: overrides.inactiveFrom ?? null,
  createdAt: 0,
});

describe('buildUpcomingHabitReminderOccurrences', () => {
  it('only plans future incomplete dates that follow the effective habit schedule', () => {
    const schedulePeriods: readonly HabitSchedulePeriod[] = [
      { effectiveFrom: date('2025-12-01'), scheduledDays: [1, 2, 3, 4, 5] },
      { effectiveFrom: date('2025-12-06'), scheduledDays: [0, 6] },
    ];
    const habits = [
      habit({
        id: 1,
        startsOn: date('2025-12-01'),
        inactiveFrom: date('2025-12-08'),
        schedulePeriods,
      }),
    ];
    const completions: readonly HabitCompletion[] = [
      { habitId: 1, date: date('2025-12-03'), completedAt: 1 },
    ];

    const occurrences = buildUpcomingHabitReminderOccurrences(
      habits,
      completions,
      new Date(2025, 11, 1, 9, 0),
    );

    expect(occurrences.map(({ date: occurrenceDate }) => occurrenceDate)).toEqual([
      date('2025-12-02'),
      date('2025-12-04'),
      date('2025-12-05'),
      date('2025-12-06'),
      date('2025-12-07'),
    ]);
  });

  it('skips reminders that have already passed today and respects the horizon', () => {
    const habits = [
      habit({
        id: 1,
        startsOn: date('2025-12-01'),
        schedulePeriods: [{ effectiveFrom: date('2025-12-01'), scheduledDays: [1, 2, 3, 4, 5, 6, 0] }],
      }),
    ];

    const occurrences = buildUpcomingHabitReminderOccurrences(habits, [], new Date(2025, 11, 1, 9, 1), 2);

    expect(occurrences.map(({ date: occurrenceDate }) => occurrenceDate)).toEqual([date('2025-12-02')]);
  });

  it('does not plan occurrences for habits with reminders disabled', () => {
    const habits = [
      habit({
        id: 1,
        startsOn: dateOnlyFromLocalDate(new Date(2025, 11, 1)),
        schedulePeriods: [{ effectiveFrom: date('2025-12-01'), scheduledDays: [1, 2, 3, 4, 5, 6, 0] }],
        reminderTime: null,
      }),
    ];

    expect(buildUpcomingHabitReminderOccurrences(habits, [], new Date(2025, 11, 1, 8, 0))).toEqual([]);
  });
});
