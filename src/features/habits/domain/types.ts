export type DateOnly = string & { readonly __brand: 'DateOnly' };

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type HabitTimeOfDay = 'anytime' | 'morning' | 'afternoon' | 'evening';
export type HabitFilter = 'all' | HabitTimeOfDay;

export interface HabitSchedulePeriod {
  readonly effectiveFrom: DateOnly;
  readonly scheduledDays: readonly Weekday[];
}

export interface HabitReminderTime {
  readonly hour: number;
  readonly minute: number;
}

export interface Habit {
  readonly id: number;
  readonly title: string;
  readonly description: string;
  readonly emoji: string;
  readonly colorHex: string;
  readonly timeOfDay: HabitTimeOfDay;
  readonly reminderTime: HabitReminderTime | null;
  readonly schedulePeriods: readonly HabitSchedulePeriod[];
  readonly startsOn: DateOnly;
  readonly inactiveFrom: DateOnly | null;
  readonly createdAt: number;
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
  readonly scheduledDays: readonly Weekday[];
  readonly reminderTime: HabitReminderTime | null;
}

export interface HabitValidationResult {
  readonly valid: boolean;
  readonly errors: Partial<Record<keyof HabitDraft, string>>;
}

export interface HabitStreak {
  readonly current: number;
  readonly best: number;
}
