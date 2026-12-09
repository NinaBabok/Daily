import type { AppLanguage } from '@/src/shared/i18n/languages';

export interface ReminderScheduler {
  requestPermission(language?: AppLanguage): Promise<boolean>;
  hasPermission(): Promise<boolean>;
  scheduleDaily(
    hour: number,
    minute: number,
    existingNotificationId?: string | null,
    language?: AppLanguage,
  ): Promise<string>;
  cancel(notificationId: string | null): Promise<void>;
}
