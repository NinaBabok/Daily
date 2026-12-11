import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import type { ReminderScheduler } from '../application/ReminderScheduler';
import i18n from '@/src/shared/i18n/i18n';
import type { AppLanguage } from '@/src/shared/i18n/languages';

const REMINDER_CHANNEL_ID = 'daily-reminders';
type NotificationApi = Pick<
  typeof Notifications,
  | 'setNotificationChannelAsync'
  | 'getPermissionsAsync'
  | 'requestPermissionsAsync'
  | 'getAllScheduledNotificationsAsync'
  | 'scheduleNotificationAsync'
  | 'cancelScheduledNotificationAsync'
>;

export class AndroidReminderScheduler implements ReminderScheduler {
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
        scheduledContent.body === body,
    );
    if (existing) {
      return existing.identifier;
    }

    return this.notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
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
}
