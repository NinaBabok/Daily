import { compareDateOnly, parseDateOnly } from '../domain/date';
import { isScheduledOn, normalizeHabitDraft, validateHabitDraft } from '../domain/rules';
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
      : await repository.update(existingId, normalized, startsOn);

  return { ok: true, habit };
}

export async function toggleHabitCompletion(
  repository: HabitRepository,
  habit: Habit,
  date: DateOnly,
  today: DateOnly,
  completedAt: number,
): Promise<boolean> {
  if (!parseDateOnly(date) || !parseDateOnly(today) || compareDateOnly(date, today) > 0) {
    return false;
  }
  if (!isScheduledOn(habit.schedulePeriods, date, habit.startsOn, habit.inactiveFrom)) {
    return false;
  }

  await repository.toggleCompletion(habit.id, date, completedAt);
  return true;
}

export function deleteHabit(
  repository: HabitRepository,
  habitId: number,
  inactiveFrom: DateOnly,
): Promise<void> {
  if (!parseDateOnly(inactiveFrom)) {
    throw new Error('Habit end date is invalid.');
  }
  return repository.delete(habitId, inactiveFrom);
}
