import { compareDateOnly, parseDateOnly } from '../domain/date';
import { isScheduledDay, normalizeHabitDraft, validateHabitDraft } from '../domain/rules';
import type { DateOnly, Habit, HabitDraft } from '../domain/types';
import type { HabitRepository } from './HabitRepository';

export type SaveHabitResult =
  | { readonly ok: true; readonly habit: Habit }
  | { readonly ok: false; readonly errors: ReturnType<typeof validateHabitDraft>['errors'] };

export async function saveHabit(
  repository: HabitRepository,
  draft: HabitDraft,
  now: number,
  existingId?: number,
): Promise<SaveHabitResult> {
  const validation = validateHabitDraft(draft);
  if (!validation.valid) {
    return { ok: false, errors: validation.errors };
  }

  const normalized = normalizeHabitDraft(draft);
  const habit =
    existingId === undefined
      ? await repository.create(normalized, now)
      : await repository.update(existingId, normalized);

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
  if (!isScheduledDay(habit.frequency, date)) {
    return false;
  }

  await repository.toggleCompletion(habit.id, date, completedAt);
  return true;
}

export function deleteHabit(repository: HabitRepository, habitId: number): Promise<void> {
  return repository.delete(habitId);
}
