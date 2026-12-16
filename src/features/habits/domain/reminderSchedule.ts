import { addDays, dateOnlyFromLocalDate } from './date';
import { isScheduledOn } from './rules';
import type { DateOnly, Habit, HabitCompletion } from './types';

export const HABIT_REMINDER_HORIZON_DAYS = 7;

export interface HabitReminderOccurrence {
  readonly habitId: number;
  readonly habitTitle: string;
  readonly date: DateOnly;
  readonly scheduledAt: number;
}

export function buildUpcomingHabitReminderOccurrences(
  habits: readonly Habit[],
  completions: readonly HabitCompletion[],
  now: Date,
  horizonDays = HABIT_REMINDER_HORIZON_DAYS,
): HabitReminderOccurrence[] {
  if (!Number.isFinite(now.getTime())) {
    throw new Error('Current time is invalid.');
  }
  if (!Number.isInteger(horizonDays) || horizonDays < 1) {
    throw new Error('Reminder horizon must be a positive number of days.');
  }

  const completedByHabit = new Map<number, Set<DateOnly>>();
  for (const completion of completions) {
    const dates = completedByHabit.get(completion.habitId) ?? new Set<DateOnly>();
    dates.add(completion.date);
    completedByHabit.set(completion.habitId, dates);
  }

  const today = dateOnlyFromLocalDate(now);
  const occurrences: HabitReminderOccurrence[] = [];
  for (let offset = 0; offset < horizonDays; offset += 1) {
    const date = addDays(today, offset);
    for (const habit of habits) {
      if (
        habit.reminderTime === null ||
        !isScheduledOn(habit.schedulePeriods, date, habit.startsOn, habit.inactiveFrom) ||
        completedByHabit.get(habit.id)?.has(date)
      ) {
        continue;
      }

      const [year, month, day] = date.split('-').map(Number);
      const scheduledAt = new Date(
        year,
        month - 1,
        day,
        habit.reminderTime.hour,
        habit.reminderTime.minute,
      ).getTime();
      if (scheduledAt <= now.getTime()) {
        continue;
      }

      occurrences.push({
        habitId: habit.id,
        habitTitle: habit.title,
        date,
        scheduledAt,
      });
    }
  }

  return occurrences.sort(
    (left, right) => left.scheduledAt - right.scheduledAt || left.habitId - right.habitId,
  );
}
