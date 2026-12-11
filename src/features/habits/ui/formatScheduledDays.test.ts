import { describe, expect, it } from '@jest/globals';

import { formatScheduledDays } from './formatScheduledDays';

const labels = {
  everyDay: 'Every day',
  weekdays: 'Weekdays',
  weekends: 'Weekends',
};

describe('formatScheduledDays', () => {
  it('uses concise labels for all days, weekdays, and weekends', () => {
    expect(formatScheduledDays([0, 1, 2, 3, 4, 5, 6], 'en', labels)).toBe('Every day');
    expect(formatScheduledDays([1, 2, 3, 4, 5], 'en', labels)).toBe('Weekdays');
    expect(formatScheduledDays([6, 0], 'en', labels)).toBe('Weekends');
  });

  it('lists the selected days for other schedules', () => {
    expect(formatScheduledDays([1, 3, 5], 'en', labels)).toBe('Mon · Wed · Fri');
  });
});
