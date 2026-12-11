import { addDays, compareDateOnly, dayOfWeek, parseDateOnly } from './date';
import type {
  DateOnly,
  Habit,
  HabitCompletion,
  HabitDraft,
  HabitSchedulePeriod,
  HabitStreak,
  HabitValidationResult,
  Weekday,
} from './types';

const HEX_COLOR_PATTERN = /^#[\da-fA-F]{6}$/;
const MAX_TITLE_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 280;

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
  if (!['anytime', 'morning', 'afternoon', 'evening'].includes(draft.timeOfDay)) {
    errors.timeOfDay = 'Choose a valid time of day.';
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

export function filterHabits(habits: readonly Habit[], filter: 'all' | Habit['timeOfDay']): Habit[] {
  return habits.filter(
    (habit) => filter === 'all' || habit.timeOfDay === 'anytime' || habit.timeOfDay === filter,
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
