export type DateOnly = string & { readonly __brand: 'DateOnly' };

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const HABIT_TIMES_OF_DAY = ['morning', 'afternoon', 'evening'] as const;
export type HabitTimeOfDay = (typeof HABIT_TIMES_OF_DAY)[number];
export type HabitFilter = 'all' | HabitTimeOfDay;

export interface HabitSchedulePeriod {
  readonly effectiveFrom: DateOnly;
  readonly scheduledDays: readonly Weekday[];
}

export interface HabitTargetPeriod {
  readonly effectiveFrom: DateOnly;
  readonly target: number;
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
  readonly timesOfDay: readonly HabitTimeOfDay[];
  readonly reminderTime: HabitReminderTime | null;
  readonly schedulePeriods: readonly HabitSchedulePeriod[];
  readonly targetPeriods?: readonly HabitTargetPeriod[];
  readonly startsOn: DateOnly;
  readonly inactiveFrom: DateOnly | null;
  readonly createdAt: number;
}

export interface HabitCompletion {
  readonly habitId: number;
  readonly date: DateOnly;
  readonly completedAt: number;
}

export interface HabitProgress extends HabitCompletion {
  readonly quantity: number;
  readonly target: number;
}

export interface HabitDraft {
  readonly title: string;
  readonly description: string;
  readonly emoji: string;
  readonly colorHex: string;
  readonly timesOfDay: readonly HabitTimeOfDay[];
  readonly scheduledDays: readonly Weekday[];
  readonly dailyTarget?: number;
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
