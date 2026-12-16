import { buildUpcomingHabitReminderOccurrences } from '@/src/features/habits/domain/reminderSchedule';
import type { HabitRepository } from '@/src/features/habits/application/HabitRepository';
import type { AppLanguage } from '@/src/shared/i18n/languages';
import type { HabitReminderScheduler } from './HabitReminderScheduler';

export async function reconcileHabitReminders(
  repository: Pick<HabitRepository, 'listAll' | 'listCompletions'>,
  scheduler: HabitReminderScheduler,
  language: AppLanguage,
  now: Date,
): Promise<void> {
  const habits = await repository.listAll();
  const completionsByHabit = await Promise.all(habits.map((habit) => repository.listCompletions(habit.id)));
  const occurrences = buildUpcomingHabitReminderOccurrences(habits, completionsByHabit.flat(), now);
  await scheduler.reconcileHabitReminders(occurrences, language);
}
