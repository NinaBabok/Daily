import type { DateOnly, Habit, HabitCompletion, HabitDraft } from '../domain/types';

export interface HabitRepository {
  listActive(): Promise<readonly Habit[]>;
  create(draft: HabitDraft, createdAt: number): Promise<Habit>;
  update(id: number, draft: HabitDraft): Promise<Habit>;
  delete(id: number): Promise<void>;
  listCompletions(habitId: number): Promise<readonly HabitCompletion[]>;
  toggleCompletion(habitId: number, date: DateOnly, completedAt: number): Promise<void>;
}
