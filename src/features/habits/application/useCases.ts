import { compareDateOnly, parseDateOnly } from '../domain/date';
import { getDailyTarget, isScheduledOn, normalizeHabitDraft, validateHabitDraft } from '../domain/rules';
import type { DateOnly, Habit, HabitDraft } from '../domain/types';
import type { HabitRepository } from './HabitRepository';

export type SaveHabitResult =
  | { readonly ok: true; readonly habit: Habit }
  | { readonly ok: false; readonly errors: ReturnType<typeof validateHabitDraft>['errors'] };

export async function saveHabit(
  repository: HabitRepository,
  draft: HabitDraft,
  now: number,
  startsOn: DateOnly,
  existingId?: number,
  targetEffectiveFrom?: DateOnly,
): Promise<SaveHabitResult> {
  if (!parseDateOnly(startsOn)) {
    throw new Error('Habit start date is invalid.');
  }
  const validation = validateHabitDraft(draft);
  if (!validation.valid) {
    return { ok: false, errors: validation.errors };
  }

  const normalized = normalizeHabitDraft(draft);
  const habit =
    existingId === undefined
      ? await repository.create(normalized, now, startsOn)
      : targetEffectiveFrom === undefined
        ? await repository.update(existingId, normalized, startsOn)
        : await repository.update(existingId, normalized, startsOn, targetEffectiveFrom);

  return { ok: true, habit };
}

export async function toggleHabitCompletion(
  repository: HabitRepository,
  habit: Habit,
  date: DateOnly,
  today: DateOnly,
  completedAt: number,
): Promise<boolean> {
  if (!canLogHabit(habit, date, today) || getDailyTarget(habit, date) !== 1) {
    return false;
  }

  await repository.toggleCompletion(habit.id, date, completedAt);
  return true;
}

export async function adjustHabitProgress(
  repository: HabitRepository,
  habit: Habit,
  date: DateOnly,
  today: DateOnly,
  delta: -1 | 1,
  loggedAt: number,
): Promise<boolean> {
  if (!canLogHabit(habit, date, today) || getDailyTarget(habit, date) <= 1) {
    return false;
  }
  await repository.adjustProgress(habit.id, date, delta, loggedAt);
  return true;
}

function canLogHabit(habit: Habit, date: DateOnly, today: DateOnly): boolean {
  return Boolean(
    parseDateOnly(date) &&
    parseDateOnly(today) &&
    compareDateOnly(date, today) <= 0 &&
    isScheduledOn(habit.schedulePeriods, date, habit.startsOn, habit.inactiveFrom),
  );
}

export function deleteHabit(repository: HabitRepository, habitId: number): Promise<void> {
  return repository.delete(habitId);
}
