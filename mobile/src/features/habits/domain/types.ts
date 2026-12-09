export type DateOnly = string & { readonly __brand: 'DateOnly' };

export type HabitFrequency = 'daily' | 'weekdays' | 'weekends';
export type HabitTimeOfDay = 'anytime' | 'morning' | 'afternoon' | 'evening';
export type HabitFilter = 'all' | HabitTimeOfDay;

export interface Habit {
  readonly id: number;
  readonly title: string;
  readonly description: string;
  readonly emoji: string;
  readonly colorHex: string;
  readonly timeOfDay: HabitTimeOfDay;
  readonly frequency: HabitFrequency;
  readonly createdAt: number;
  readonly archivedAt: number | null;
}

export interface HabitCompletion {
  readonly habitId: number;
  readonly date: DateOnly;
  readonly completedAt: number;
}

export interface HabitDraft {
  readonly title: string;
  readonly description: string;
  readonly emoji: string;
  readonly colorHex: string;
  readonly timeOfDay: HabitTimeOfDay;
  readonly frequency: HabitFrequency;
}

export interface HabitValidationResult {
  readonly valid: boolean;
  readonly errors: Partial<Record<keyof HabitDraft, string>>;
}

export interface HabitStreak {
  readonly current: number;
  readonly best: number;
}
