import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import type { ReminderScheduler } from '../application/ReminderScheduler';
import type { HabitReminderScheduler } from '../application/HabitReminderScheduler';
import type { HabitReminderOccurrence } from '@/src/features/habits/domain/reminderSchedule';
import { parseDateOnly } from '@/src/features/habits/domain/date';
import i18n from '@/src/shared/i18n/i18n';
import type { AppLanguage } from '@/src/shared/i18n/languages';

const REMINDER_CHANNEL_ID = 'daily-reminders';
export const HABIT_REMINDER_TYPE = 'daily-habit-reminder';
export const GENERAL_REMINDER_TYPE = 'daily-general-reminder';
type NotificationApi = Pick<
  typeof Notifications,
  | 'setNotificationChannelAsync'
  | 'getPermissionsAsync'
  | 'requestPermissionsAsync'
  | 'getAllScheduledNotificationsAsync'
  | 'scheduleNotificationAsync'
  | 'cancelScheduledNotificationAsync'
>;

interface HabitReminderData {
  readonly habitId: number;
  readonly date: HabitReminderOccurrence['date'];
  readonly scheduledAt: number;
}

function isHabitReminderData(data: unknown): boolean {
  return typeof data === 'object' && data !== null && 'type' in data && data.type === HABIT_REMINDER_TYPE;
}

function readHabitReminderData(data: unknown): HabitReminderData | null {
  if (typeof data !== 'object' || data === null) {
    return null;
  }
  const values = data as Record<string, unknown>;
  const date = typeof values.date === 'string' ? parseDateOnly(values.date) : null;
  if (
    values.type !== HABIT_REMINDER_TYPE ||
    typeof values.habitId !== 'number' ||
    !Number.isInteger(values.habitId) ||
    !date ||
    typeof values.scheduledAt !== 'number' ||
    !Number.isFinite(values.scheduledAt)
  ) {
    return null;
  }
  return {
    habitId: values.habitId,
    date,
    scheduledAt: values.scheduledAt,
  };
}

function occurrenceKey(habitId: number, date: HabitReminderOccurrence['date']): string {
  return `${habitId}:${date}`;
}

export class AndroidReminderScheduler implements ReminderScheduler, HabitReminderScheduler {
  private reconciliation = Promise.resolve();

  constructor(private readonly notifications: NotificationApi = Notifications) {}

  private assertAndroid(): void {
    if (Platform.OS !== 'android') {
      throw new Error('Daily reminders are currently available on Android only.');
    }
  }

  private async configureChannel(language: AppLanguage): Promise<void> {
    const translate = i18n.getFixedT(language);
    await this.notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: translate('notifications.channel'),
      description: translate('notifications.channelDescription'),
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      vibrationPattern: [0, 200],
    });
  }

  async requestPermission(language: AppLanguage = 'en'): Promise<boolean> {
    this.assertAndroid();
    await this.configureChannel(language);

    const current = await this.notifications.getPermissionsAsync();
    const permission = current.granted ? current : await this.notifications.requestPermissionsAsync();
    return permission.granted;
  }

  async hasPermission(): Promise<boolean> {
    this.assertAndroid();
    const permission = await this.notifications.getPermissionsAsync();
    return permission.granted;
  }

  async scheduleDaily(
    hour: number,
    minute: number,
    existingNotificationId: string | null = null,
    language: AppLanguage = 'en',
  ): Promise<string> {
    this.assertAndroid();
    await this.configureChannel(language);
    const translate = i18n.getFixedT(language);
    const title = translate('notifications.title');
    const body = translate('notifications.body');
    const scheduled = await this.notifications.getAllScheduledNotificationsAsync();
    const existing = scheduled.find(
      ({ identifier, trigger, content: scheduledContent }) =>
        identifier === existingNotificationId &&
        trigger !== null &&
        'type' in trigger &&
        trigger.type === Notifications.SchedulableTriggerInputTypes.DAILY &&
        'hour' in trigger &&
        trigger.hour === hour &&
        'minute' in trigger &&
        trigger.minute === minute &&
        scheduledContent.title === title &&
        scheduledContent.body === body &&
        scheduledContent.data?.type === GENERAL_REMINDER_TYPE,
    );
    if (existing) {
      return existing.identifier;
    }

    return this.notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: { type: GENERAL_REMINDER_TYPE },
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: REMINDER_CHANNEL_ID,
        delivery: 'bestEffort',
      },
    });
  }

  async cancel(notificationId: string | null): Promise<void> {
    this.assertAndroid();
    if (notificationId) {
      await this.notifications.cancelScheduledNotificationAsync(notificationId);
    }
  }

  reconcileHabitReminders(
    occurrences: readonly HabitReminderOccurrence[],
    language: AppLanguage,
  ): Promise<void> {
    const reconciliation = this.reconciliation.then(() =>
      this.performHabitReminderReconciliation(occurrences, language),
    );
    this.reconciliation = reconciliation.catch(() => undefined);
    return reconciliation;
  }

  private async performHabitReminderReconciliation(
    occurrences: readonly HabitReminderOccurrence[],
    language: AppLanguage,
  ): Promise<void> {
    this.assertAndroid();
    await this.configureChannel(language);
    const scheduled = await this.notifications.getAllScheduledNotificationsAsync();
    const existing = scheduled.filter(({ content }) => isHabitReminderData(content.data));
    const planned = new Map(
      occurrences.map((occurrence) => [occurrenceKey(occurrence.habitId, occurrence.date), occurrence]),
    );

    if (!(await this.hasPermission())) {
      await Promise.all(
        existing.map(({ identifier }) => this.notifications.cancelScheduledNotificationAsync(identifier)),
      );
      return;
    }

    const translate = i18n.getFixedT(language);
    const body = translate('notifications.habitBody');
    const titleFor = (occurrence: HabitReminderOccurrence) =>
      translate('notifications.habitTitle', { habit: occurrence.habitTitle });
    for (const notification of existing) {
      const data = readHabitReminderData(notification.content.data);
      if (!data) {
        await this.notifications.cancelScheduledNotificationAsync(notification.identifier);
        continue;
      }
      const key = occurrenceKey(data.habitId, data.date);
      const occurrence = planned.get(key);
      if (
        occurrence &&
        data.scheduledAt === occurrence.scheduledAt &&
        notification.content.title === titleFor(occurrence) &&
        notification.content.body === body
      ) {
        planned.delete(key);
      } else {
        await this.notifications.cancelScheduledNotificationAsync(notification.identifier);
      }
    }

    for (const occurrence of planned.values()) {
      await this.notifications.scheduleNotificationAsync({
        content: {
          title: titleFor(occurrence),
          body,
          data: {
            type: HABIT_REMINDER_TYPE,
            habitId: occurrence.habitId,
            date: occurrence.date,
            scheduledAt: occurrence.scheduledAt,
          },
          sound: 'default',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(occurrence.scheduledAt),
          channelId: REMINDER_CHANNEL_ID,
          delivery: 'bestEffort',
        },
      });
    }
  }
}

export const androidReminderScheduler = new AndroidReminderScheduler();
