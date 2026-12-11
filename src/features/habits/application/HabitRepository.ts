import type { DateOnly, Habit, HabitCompletion, HabitDraft } from '../domain/types';

export interface HabitRepository {
  listAll(): Promise<readonly Habit[]>;
  create(draft: HabitDraft, createdAt: number, startsOn: DateOnly): Promise<Habit>;
  update(id: number, draft: HabitDraft, effectiveFrom: DateOnly): Promise<Habit>;
  delete(id: number, inactiveFrom: DateOnly): Promise<void>;
  listCompletions(habitId: number): Promise<readonly HabitCompletion[]>;
  toggleCompletion(habitId: number, date: DateOnly, completedAt: number): Promise<void>;
}
