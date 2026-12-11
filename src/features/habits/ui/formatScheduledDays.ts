import type { Weekday } from '../domain/types';

const weekdaysMondayFirst: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 0];
const weekdaysOnly: readonly Weekday[] = [1, 2, 3, 4, 5];
const weekendDays: readonly Weekday[] = [0, 6];

interface ScheduleLabels {
  readonly everyDay: string;
  readonly weekdays: string;
  readonly weekends: string;
}

function matchesDays(selected: readonly Weekday[], expected: readonly Weekday[]): boolean {
  return selected.length === expected.length && expected.every((day) => selected.includes(day));
}

export function formatScheduledDays(
  days: readonly Weekday[],
  language: string,
  labels: ScheduleLabels,
): string {
  if (matchesDays(days, weekdaysMondayFirst)) {
    return labels.everyDay;
  }
  if (matchesDays(days, weekdaysOnly)) {
    return labels.weekdays;
  }
  if (matchesDays(days, weekendDays)) {
    return labels.weekends;
  }

  return weekdaysMondayFirst
    .filter((weekday) => days.includes(weekday))
    .map((weekday) => {
      const date = new Date(2024, 0, weekday === 0 ? 7 : weekday, 12);
      return date.toLocaleDateString(language, { weekday: 'short' });
    })
    .join(' · ');
}
