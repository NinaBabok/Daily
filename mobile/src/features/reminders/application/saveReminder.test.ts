import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { Platform } from 'react-native';

import type { ReminderPreferencesRepository } from './ReminderPreferencesRepository';
import type { ReminderScheduler } from './ReminderScheduler';
import { saveReminder } from './saveReminder';
import type { ReminderPreferences } from '../domain/reminderPreferences';

describe('saveReminder', () => {
  const originalPlatform = Platform.OS;
  const initial: ReminderPreferences = {
    enabled: true,
    hour: 21,
    minute: 15,
    notificationId: 'old-reminder',
  };

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
  });

  it('persists reminders as disabled when notification permission is denied', async () => {
    let saved: ReminderPreferences | undefined;
    const canceled: (string | null)[] = [];
    let scheduled = false;
    const repository: ReminderPreferencesRepository = {
      get: async () => initial,
      save: async (preferences) => {
        saved = preferences;
      },
    };
    const scheduler: ReminderScheduler = {
      requestPermission: async (language) => {
        expect(language).toBe('en');
        return false;
      },
      hasPermission: async () => false,
      scheduleDaily: async () => {
        scheduled = true;
        return 'unexpected-reminder';
      },
      cancel: async (id) => {
        canceled.push(id);
      },
    };

    const result = await saveReminder(repository, scheduler, initial);

    expect(result.status).toBe('permission-denied');
    expect(result.preferences).toEqual({ ...initial, enabled: false, notificationId: null });
    expect(saved).toEqual(result.preferences);
    expect(canceled).toEqual(['old-reminder']);
    expect(scheduled).toBe(false);
  });

  it('persists the scheduled identifier and cancels the previous schedule', async () => {
    let saved: ReminderPreferences | undefined;
    const canceled: (string | null)[] = [];
    const repository: ReminderPreferencesRepository = {
      get: async () => initial,
      save: async (preferences) => {
        saved = preferences;
      },
    };
    const scheduler: ReminderScheduler = {
      requestPermission: async () => true,
      hasPermission: async () => true,
      scheduleDaily: async (hour, minute, previousId, language) => {
        expect({ hour, minute, previousId, language }).toEqual({
          hour: 21,
          minute: 15,
          previousId: 'old-reminder',
          language: 'en',
        });
        return 'new-reminder';
      },
      cancel: async (id) => {
        canceled.push(id);
      },
    };

    const result = await saveReminder(repository, scheduler, initial);

    expect(result.status).toBe('scheduled');
    expect(result.preferences).toEqual({ ...initial, notificationId: 'new-reminder' });
    expect(saved).toEqual(result.preferences);
    expect(canceled).toEqual(['old-reminder']);
  });
});
