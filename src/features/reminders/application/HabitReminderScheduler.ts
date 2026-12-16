import type { AppLanguage } from '@/src/shared/i18n/languages';
import type { HabitReminderOccurrence } from '@/src/features/habits/domain/reminderSchedule';

export interface HabitReminderScheduler {
  reconcileHabitReminders(
    occurrences: readonly HabitReminderOccurrence[],
    language: AppLanguage,
  ): Promise<void>;
}
