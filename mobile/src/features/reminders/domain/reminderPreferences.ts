export interface ReminderPreferences {
  readonly enabled: boolean;
  readonly hour: number;
  readonly minute: number;
  readonly notificationId: string | null;
}

export const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  enabled: false,
  hour: 20,
  minute: 0,
  notificationId: null,
};

export interface ReminderTime {
  readonly hour: number;
  readonly minute: number;
}

export function parseReminderTime(value: string): ReminderTime | null {
  const match = /^(0\d|1\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) {
    return null;
  }

  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function formatReminderTime({ hour, minute }: ReminderTime): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
