import { addDays, compareDateOnly, dayOfWeek, parseDateOnly } from './date';
import { HABIT_TIMES_OF_DAY } from './types';
import type {
  DateOnly,
  Habit,
  HabitCompletion,
  HabitDraft,
  HabitFilter,
  HabitSchedulePeriod,
  HabitStreak,
  HabitValidationResult,
  Weekday,
} from './types';

const HEX_COLOR_PATTERN = /^#[\da-fA-F]{6}$/;
const MAX_TITLE_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 280;
export const MAX_DAILY_TARGET = 50;

export function isValidDailyTarget(target: number): boolean {
  return Number.isInteger(target) && target >= 1 && target <= MAX_DAILY_TARGET;
}

export function areValidHabitTimes(times: HabitDraft['timesOfDay']): boolean {
  return (
    new Set(times).size === times.length &&
    Array.from(times).every((time) => HABIT_TIMES_OF_DAY.includes(time))
  );
}

export function getDailyTarget(habit: Habit, date: DateOnly): number {
  let target = 1;
  for (const period of habit.targetPeriods ?? []) {
    if (compareDateOnly(period.effectiveFrom, date) > 0) {
      break;
    }
    target = period.target;
  }
  return target;
}

export function validateHabitDraft(draft: HabitDraft): HabitValidationResult {
  const errors: HabitValidationResult['errors'] = {};
  const title = draft.title.trim();
  const description = draft.description.trim();

  if (title.length === 0) {
    errors.title = 'Enter a habit name.';
  } else if (title.length > MAX_TITLE_LENGTH) {
    errors.title = `Use ${MAX_TITLE_LENGTH} characters or fewer.`;
  }

  if (description.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use ${MAX_DESCRIPTION_LENGTH} characters or fewer.`;
  }
  if (!HEX_COLOR_PATTERN.test(draft.colorHex)) {
    errors.colorHex = 'Choose a valid color.';
  }
  if (!isValidDailyTarget(draft.dailyTarget ?? 1)) {
    errors.dailyTarget = 'Choose a valid daily target.';
  }
  if (!areValidHabitTimes(draft.timesOfDay)) {
    errors.timesOfDay = 'Choose a valid time of day.';
  }
  if (
    draft.reminderTime !== null &&
    (!Number.isInteger(draft.reminderTime.hour) ||
      draft.reminderTime.hour < 0 ||
      draft.reminderTime.hour > 23 ||
      !Number.isInteger(draft.reminderTime.minute) ||
      draft.reminderTime.minute < 0 ||
      draft.reminderTime.minute > 59)
  ) {
    errors.reminderTime = 'Choose a valid reminder time.';
  }
  if (
    draft.scheduledDays.length === 0 ||
    draft.scheduledDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
    new Set(draft.scheduledDays).size !== draft.scheduledDays.length
  ) {
    errors.scheduledDays = 'Choose at least one valid day.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function normalizeHabitDraft(draft: HabitDraft): HabitDraft {
  return {
    ...draft,
    title: draft.title.trim(),
    description: draft.description.trim(),
    colorHex: draft.colorHex.toUpperCase(),
    scheduledDays: [...draft.scheduledDays].sort((left, right) => left - right),
  };
}

export function getScheduledDaysOn(
  schedulePeriods: readonly HabitSchedulePeriod[],
  date: DateOnly,
): readonly Weekday[] {
  let scheduledDays: readonly Weekday[] = [];
  for (const period of schedulePeriods) {
    if (compareDateOnly(period.effectiveFrom, date) > 0) {
      break;
    }
    scheduledDays = period.scheduledDays;
  }
  return scheduledDays;
}

export function isScheduledOn(
  schedulePeriods: readonly HabitSchedulePeriod[],
  date: DateOnly,
  startsOn: DateOnly,
  inactiveFrom?: DateOnly | null,
): boolean {
  if (compareDateOnly(date, startsOn) < 0 || (inactiveFrom && compareDateOnly(date, inactiveFrom) >= 0)) {
    return false;
  }
  return getScheduledDaysOn(schedulePeriods, date).includes(dayOfWeek(date));
}

export function isHabitCompletedOn(
  completions: readonly HabitCompletion[],
  habitId: number,
  date: DateOnly,
): boolean {
  return completions.some((completion) => completion.habitId === habitId && completion.date === date);
}

export function calculateAllHabitsStreaks(
  habits: readonly Habit[],
  completionDatesByHabit: ReadonlyMap<number, readonly DateOnly[]>,
  today: DateOnly,
): HabitStreak {
  if (habits.length === 0 || !parseDateOnly(today)) {
    return { current: 0, best: 0 };
  }

  const completedDatesByHabit = new Map<number, ReadonlySet<DateOnly>>();
  for (const [habitId, dates] of completionDatesByHabit) {
    completedDatesByHabit.set(habitId, new Set(dates));
  }

  let firstDate = habits[0]!.startsOn;
  for (const habit of habits) {
    if (compareDateOnly(habit.startsOn, firstDate) < 0) {
      firstDate = habit.startsOn;
    }
  }

  let currentStreak = 0;
  let bestStreak = 0;
  for (let date = firstDate; compareDateOnly(date, today) <= 0; date = addDays(date, 1)) {
    const scheduledHabits = habits.filter((habit) =>
      isScheduledOn(habit.schedulePeriods, date, habit.startsOn, habit.inactiveFrom),
    );
    if (scheduledHabits.length === 0) {
      continue;
    }

    const allScheduledHabitsCompleted = scheduledHabits.every((habit) =>
      completedDatesByHabit.get(habit.id)?.has(date),
    );
    if (allScheduledHabitsCompleted) {
      currentStreak += 1;
      bestStreak = Math.max(bestStreak, currentStreak);
    } else if (date !== today) {
      currentStreak = 0;
    }
  }

  return { current: currentStreak, best: bestStreak };
}

export function filterHabits(habits: readonly Habit[], filter: HabitFilter): Habit[] {
  return habits.filter(
    (habit) => filter === 'all' || habit.timesOfDay.length === 0 || habit.timesOfDay.includes(filter),
  );
}

export function calculateStreaks(
  schedulePeriods: readonly HabitSchedulePeriod[],
  completionDates: readonly DateOnly[],
  referenceDate: DateOnly,
  today: DateOnly,
  startsOn: DateOnly,
  inactiveFrom?: DateOnly | null,
): HabitStreak {
  const reference = parseDateOnly(referenceDate);
  const currentDay = parseDateOnly(today);
  if (!reference || !currentDay || compareDateOnly(referenceDate, startsOn) < 0) {
    return { current: 0, best: 0 };
  }

  const completed = new Set(
    completionDates.filter(
      (date) =>
        parseDateOnly(date) &&
        compareDateOnly(date, referenceDate) <= 0 &&
        compareDateOnly(date, startsOn) >= 0 &&
        (!inactiveFrom || compareDateOnly(date, inactiveFrom) < 0),
    ),
  );
  const scheduledCompletions = [...completed]
    .filter((date) => isScheduledOn(schedulePeriods, date, startsOn, inactiveFrom))
    .sort(compareDateOnly);

  let best = 0;
  let run = 0;
  let previous: DateOnly | null = null;

  for (const date of scheduledCompletions) {
    if (previous === null) {
      run = 1;
    } else {
      let cursor = addDays(previous, 1);
      while (
        compareDateOnly(cursor, date) < 0 &&
        !isScheduledOn(schedulePeriods, cursor, startsOn, inactiveFrom)
      ) {
        cursor = addDays(cursor, 1);
      }
      run = cursor === date ? run + 1 : 1;
    }
    best = Math.max(best, run);
    previous = date;
  }

  if (inactiveFrom && compareDateOnly(referenceDate, inactiveFrom) >= 0) {
    return { current: 0, best };
  }

  let anchor = referenceDate;
  if (!isScheduledOn(schedulePeriods, anchor, startsOn, inactiveFrom)) {
    do {
      anchor = addDays(anchor, -1);
    } while (
      compareDateOnly(anchor, '0001-01-01' as DateOnly) > 0 &&
      (!startsOn || compareDateOnly(anchor, startsOn) >= 0) &&
      !isScheduledOn(schedulePeriods, anchor, startsOn, inactiveFrom)
    );
  } else if (!completed.has(anchor)) {
    if (referenceDate !== today) {
      return { current: 0, best };
    }
    do {
      anchor = addDays(anchor, -1);
    } while (
      compareDateOnly(anchor, '0001-01-01' as DateOnly) > 0 &&
      (!startsOn || compareDateOnly(anchor, startsOn) >= 0) &&
      !isScheduledOn(schedulePeriods, anchor, startsOn, inactiveFrom)
    );
  }

  if (!completed.has(anchor) || !isScheduledOn(schedulePeriods, anchor, startsOn, inactiveFrom)) {
    return { current: 0, best };
  }

  let current = 0;
  let cursor = anchor;
  while (completed.has(cursor)) {
    current += 1;
    do {
      cursor = addDays(cursor, -1);
    } while (
      compareDateOnly(cursor, '0001-01-01' as DateOnly) > 0 &&
      (!startsOn || compareDateOnly(cursor, startsOn) >= 0) &&
      !isScheduledOn(schedulePeriods, cursor, startsOn, inactiveFrom)
    );
  }

  return { current, best: Math.max(best, current) };
}

export function toggleCompletionDate(
  completionDates: readonly DateOnly[],
  date: DateOnly,
  today: DateOnly,
  schedulePeriods: readonly HabitSchedulePeriod[],
  startsOn: DateOnly,
  inactiveFrom?: DateOnly | null,
): DateOnly[] {
  if (
    !parseDateOnly(date) ||
    !parseDateOnly(today) ||
    compareDateOnly(date, today) > 0 ||
    !isScheduledOn(schedulePeriods, date, startsOn, inactiveFrom)
  ) {
    return [...completionDates];
  }
  const existing = new Set(completionDates);
  if (existing.has(date)) {
    existing.delete(date);
  } else {
    existing.add(date);
  }
  return [...existing].sort(compareDateOnly);
}
