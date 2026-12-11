import { describe, expect, it } from '@jest/globals';

import { DEFAULT_REMINDER_PREFERENCES, formatReminderTime, parseReminderTime } from './reminderPreferences';

describe('reminder preferences', () => {
  it('defaults to opt-in disabled at 20:00 local time', () => {
    expect(DEFAULT_REMINDER_PREFERENCES).toEqual({
      enabled: false,
      hour: 20,
      minute: 0,
      notificationId: null,
    });
  });

  it.each([
    ['00:00', { hour: 0, minute: 0 }],
    ['09:05', { hour: 9, minute: 5 }],
    ['23:59', { hour: 23, minute: 59 }],
  ])('parses valid local time %s', (value, expected) => {
    expect(parseReminderTime(value)).toEqual(expected);
  });

  it.each(['', '9:05', '24:00', '12:60', '12:5a', ' 12:00'])('rejects invalid time %s', (value) => {
    expect(parseReminderTime(value)).toBeNull();
  });

  it('formats a local time with two-digit fields', () => {
    expect(formatReminderTime({ hour: 9, minute: 5 })).toBe('09:05');
  });
});
