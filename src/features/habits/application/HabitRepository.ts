import type {
  DateOnly,
  Habit,
  HabitCompletion,
  HabitDraft,
  HabitProgress,
  HabitReminderTime,
} from '../domain/types';

export interface HabitRepository {
  listAll(): Promise<readonly Habit[]>;
  create(draft: HabitDraft, createdAt: number, startsOn: DateOnly): Promise<Habit>;
  update(
    id: number,
    draft: HabitDraft,
    effectiveFrom: DateOnly,
    targetEffectiveFrom?: DateOnly,
  ): Promise<Habit>;
  updateReminderTime(id: number, reminderTime: HabitReminderTime | null): Promise<void>;
  delete(id: number): Promise<void>;
  listCompletions(habitId: number): Promise<readonly HabitCompletion[]>;
  listProgress(habitId: number): Promise<readonly HabitProgress[]>;
  toggleCompletion(habitId: number, date: DateOnly, completedAt: number): Promise<void>;
  adjustProgress(habitId: number, date: DateOnly, delta: -1 | 1, loggedAt: number): Promise<void>;
}
