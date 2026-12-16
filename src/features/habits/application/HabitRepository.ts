import type { DateOnly, Habit, HabitCompletion, HabitDraft, HabitReminderTime } from '../domain/types';

export interface HabitRepository {
  listAll(): Promise<readonly Habit[]>;
  create(draft: HabitDraft, createdAt: number, startsOn: DateOnly): Promise<Habit>;
  update(id: number, draft: HabitDraft, effectiveFrom: DateOnly): Promise<Habit>;
  updateReminderTime(id: number, reminderTime: HabitReminderTime | null): Promise<void>;
  delete(id: number): Promise<void>;
  listCompletions(habitId: number): Promise<readonly HabitCompletion[]>;
  toggleCompletion(habitId: number, date: DateOnly, completedAt: number): Promise<void>;
}
