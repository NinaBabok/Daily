import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Linking, Platform } from 'react-native';

import type { DateOnly, Habit, HabitReminderTime } from '@/src/features/habits/domain/types';
import { SQLiteHabitRepository } from '@/src/features/habits/data/SQLiteHabitRepository';
import { AndroidReminderScheduler } from '../data/AndroidReminderScheduler';
import HabitReminderManagementScreen from './HabitReminderManagementScreen';

jest.mock('expo-sqlite', () => {
  const database = {};
  return { useSQLiteContext: jest.fn(() => database) };
});
jest.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('expo-notifications', () => ({}));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-US' }] }));
jest.mock('uniwind', () => ({
  withUniwind: (component: unknown) => component,
  useCSSVariable: (name: string) =>
    ({
      '--color-daily-accent': '#6C63FF',
      '--color-daily-surface': '#FFFFFF',
      '--color-daily-border-strong': '#E8E6EF',
    })[name],
}));
jest.mock('@/src/shared/i18n/LocaleProvider', () => ({
  useAppLocale: () => ({ language: 'en' }),
}));
jest.mock('expo-router', () => {
  const React = jest.requireActual('react') as typeof import('react');
  return {
    router: {
      back: jest.fn(),
      canGoBack: jest.fn(() => true),
      navigate: jest.fn(),
      push: jest.fn(),
      replace: jest.fn(),
    },
    useFocusEffect: (callback: () => void | (() => void)) => React.useEffect(callback, [callback]),
  };
});
jest.mock('@/src/features/habits/data/SQLiteHabitRepository', () => ({
  SQLiteHabitRepository: { create: jest.fn() },
}));

const habit: Habit = {
  id: 1,
  title: 'Read',
  description: '',
  emoji: '📖',
  colorHex: '#6C63FF',
  timeOfDay: 'anytime',
  reminderTime: null,
  schedulePeriods: [{ effectiveFrom: '2020-01-01' as DateOnly, scheduledDays: [1, 2, 3, 4, 5] }],
  startsOn: '2020-01-01' as DateOnly,
  inactiveFrom: null,
  createdAt: 1,
};
const originalPlatform = Platform.OS;
let storedHabits: Habit[] = [];
const habitRepository = {
  listAll: jest.fn<() => Promise<readonly Habit[]>>(),
  listCompletions: jest.fn<(habitId: number) => Promise<readonly []>>(),
  updateReminderTime: jest.fn<(id: number, time: HabitReminderTime | null) => Promise<void>>(),
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  storedHabits = [{ ...habit }];
  habitRepository.listAll.mockImplementation(async () => storedHabits);
  habitRepository.listCompletions.mockResolvedValue([]);
  habitRepository.updateReminderTime.mockImplementation(async (id, reminderTime) => {
    storedHabits = storedHabits.map((item) => (item.id === id ? { ...item, reminderTime } : item));
  });
  jest
    .mocked(SQLiteHabitRepository.create)
    .mockResolvedValue(habitRepository as unknown as SQLiteHabitRepository);
  jest.spyOn(AndroidReminderScheduler.prototype, 'requestPermission').mockResolvedValue(true);
  jest.spyOn(AndroidReminderScheduler.prototype, 'reconcileHabitReminders').mockResolvedValue();
});

afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
});

describe('HabitReminderManagementScreen', () => {
  it('enables a reminder with the default time and reconciles scheduled notifications', async () => {
    const { getByTestId } = await render(<HabitReminderManagementScreen />);

    await waitFor(() =>
      expect(getByTestId('habit-reminder-switch-1').props.accessibilityState.checked).toBe(false),
    );
    expect(getByTestId('habit-reminder-switch-1').props.trackColorForTrue).toBe('#6C63FF');
    expect(getByTestId('habit-reminder-switch-1').props.trackColorForFalse).toBe('#E8E6EF');
    expect(getByTestId('habit-reminder-switch-1').props.thumbTintColor).toBe('#FFFFFF');
    await fireEvent(getByTestId('habit-reminder-switch-1'), 'valueChange', true);

    await waitFor(() =>
      expect(habitRepository.updateReminderTime).toHaveBeenCalledWith(1, { hour: 9, minute: 0 }),
    );
    expect(AndroidReminderScheduler.prototype.requestPermission).toHaveBeenCalledWith('en');
    expect(AndroidReminderScheduler.prototype.reconcileHabitReminders).toHaveBeenCalledWith(
      expect.any(Array),
      'en',
    );
    expect(getByTestId('habit-reminder-time-1')).toBeTruthy();
  });

  it('keeps the reminder off and offers system settings when permission is denied', async () => {
    jest.spyOn(AndroidReminderScheduler.prototype, 'requestPermission').mockResolvedValue(false);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const { getByRole, getByTestId, getByText } = await render(<HabitReminderManagementScreen />);

    await waitFor(() =>
      expect(getByTestId('habit-reminder-switch-1').props.accessibilityState.checked).toBe(false),
    );
    await fireEvent(getByTestId('habit-reminder-switch-1'), 'valueChange', true);

    await waitFor(() =>
      expect(
        getByText(
          'Notifications are off, so this reminder wasn’t changed. Turn them on in system settings, then try again.',
        ),
      ).toBeTruthy(),
    );
    expect(habitRepository.updateReminderTime).not.toHaveBeenCalled();
    expect(getByTestId('habit-reminder-switch-1').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(getByRole('button', { name: 'Open notification settings' }));
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('saves a selected time for an enabled reminder', async () => {
    storedHabits = [{ ...habit, reminderTime: { hour: 8, minute: 30 } }];
    const { getByTestId, queryByText } = await render(<HabitReminderManagementScreen />);

    await waitFor(() => expect(getByTestId('habit-reminder-time-1')).toBeTruthy());
    expect(queryByText('⌄')).toBeNull();
    await fireEvent.press(getByTestId('habit-reminder-time-1'));
    const selectedTime = new Date(2026, 11, 12, 10, 15);
    await act(async () => {
      jest
        .mocked(DateTimePickerAndroid.open)
        .mock.calls[0]?.[0].onValueChange?.(
          { nativeEvent: { timestamp: selectedTime.getTime(), utcOffset: 0 } },
          selectedTime,
        );
    });

    expect(habitRepository.updateReminderTime).not.toHaveBeenCalled();
    await fireEvent.press(getByTestId('habit-reminder-save-1'));

    await waitFor(() =>
      expect(habitRepository.updateReminderTime).toHaveBeenCalledWith(1, { hour: 10, minute: 15 }),
    );
    expect(AndroidReminderScheduler.prototype.reconcileHabitReminders).toHaveBeenCalled();
  });

  it('does not show habits that have already ended', async () => {
    storedHabits = [
      { ...habit },
      { ...habit, id: 2, title: 'Ended', inactiveFrom: '2000-01-01' as DateOnly },
    ];
    const { getByText, queryByText } = await render(<HabitReminderManagementScreen />);

    await waitFor(() => expect(getByText('Read')).toBeTruthy());
    expect(queryByText('Ended')).toBeNull();
  });

  it('explains that per-habit reminders are unavailable off Android', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const { getByTestId, getByText } = await render(<HabitReminderManagementScreen />);

    await waitFor(() =>
      expect(getByText('Per-habit reminders are currently available on Android.')).toBeTruthy(),
    );
    expect(getByTestId('habit-reminder-switch-1').props.accessibilityState.disabled).toBe(true);
  });
});
