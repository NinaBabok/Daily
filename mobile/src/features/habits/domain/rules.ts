import { addDays, compareDateOnly, dayOfWeek, parseDateOnly } from './date';
import type {
  DateOnly,
  Habit,
  HabitCompletion,
  HabitDraft,
  HabitFrequency,
  HabitStreak,
  HabitValidationResult,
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
  if (!['daily', 'weekdays', 'weekends'].includes(draft.frequency)) {
    errors.frequency = 'Choose a valid frequency.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function normalizeHabitDraft(draft: HabitDraft): HabitDraft {
  return {
    ...draft,
    title: draft.title.trim(),
    description: draft.description.trim(),
    colorHex: draft.colorHex.toUpperCase(),
  };
}

export function isScheduledDay(frequency: HabitFrequency, date: DateOnly): boolean {
  const weekday = dayOfWeek(date);
  switch (frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return weekday >= 1 && weekday <= 5;
    case 'weekends':
      return weekday === 0 || weekday === 6;
  }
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
    (habit) => habit.archivedAt === null && (filter === 'all' || habit.timeOfDay === filter),
  );
}

export function calculateStreaks(
  frequency: HabitFrequency,
  completionDates: readonly DateOnly[],
  referenceDate: DateOnly,
  today: DateOnly,
): HabitStreak {
  const reference = parseDateOnly(referenceDate);
  const currentDay = parseDateOnly(today);
  if (!reference || !currentDay) {
    return { current: 0, best: 0 };
  }

  const completed = new Set(
    completionDates.filter((date) => parseDateOnly(date) && compareDateOnly(date, referenceDate) <= 0),
  );
  const scheduledCompletions = [...completed]
    .filter((date) => isScheduledDay(frequency, date))
    .sort(compareDateOnly);

  let best = 0;
  let run = 0;
  let previous: DateOnly | null = null;

  for (const date of scheduledCompletions) {
    if (previous === null) {
      run = 1;
    } else {
      let cursor = addDays(previous, 1);
      while (compareDateOnly(cursor, date) < 0 && !isScheduledDay(frequency, cursor)) {
        cursor = addDays(cursor, 1);
      }
      run = cursor === date ? run + 1 : 1;
    }
    best = Math.max(best, run);
    previous = date;
  }

  let anchor = referenceDate;
  if (!isScheduledDay(frequency, anchor)) {
    do {
      anchor = addDays(anchor, -1);
    } while (compareDateOnly(anchor, '0001-01-01' as DateOnly) > 0 && !isScheduledDay(frequency, anchor));
  } else if (!completed.has(anchor)) {
    if (referenceDate !== today) {
      return { current: 0, best };
    }
    do {
      anchor = addDays(anchor, -1);
    } while (compareDateOnly(anchor, '0001-01-01' as DateOnly) > 0 && !isScheduledDay(frequency, anchor));
  }

  if (!completed.has(anchor) || !isScheduledDay(frequency, anchor)) {
    return { current: 0, best };
  }

  let current = 0;
  let cursor = anchor;
  while (completed.has(cursor)) {
    current += 1;
    do {
      cursor = addDays(cursor, -1);
    } while (compareDateOnly(cursor, '0001-01-01' as DateOnly) > 0 && !isScheduledDay(frequency, cursor));
  }

  return { current, best: Math.max(best, current) };
}

export function toggleCompletionDate(
  completionDates: readonly DateOnly[],
  date: DateOnly,
  today: DateOnly,
  frequency: HabitFrequency = 'daily',
): DateOnly[] {
  if (
    !parseDateOnly(date) ||
    !parseDateOnly(today) ||
    compareDateOnly(date, today) > 0 ||
    !isScheduledDay(frequency, date)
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
