import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SQLite from 'expo-sqlite';
import { Linking, Platform } from 'react-native';
import { router } from 'expo-router';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

import type { DateOnly, Habit } from '@/src/features/habits/domain/types';
import { SQLiteHabitRepository } from '@/src/features/habits/data/SQLiteHabitRepository';
import { AndroidReminderScheduler } from '../data/AndroidReminderScheduler';
import { LocaleProvider } from '@/src/shared/i18n/LocaleProvider';
import { useAppTheme } from '@/src/shared/theme/ThemeProvider';
import type { ThemePreference } from '@/src/shared/theme/themePreference';
import ReminderSettingsScreen from './ReminderSettingsScreen';

type MockDatabase = {
  getFirstAsync: ReturnType<typeof jest.fn>;
  runAsync: ReturnType<typeof jest.fn>;
};

jest.mock('expo-sqlite', () => {
  const database = {
    getFirstAsync: jest.fn(),
    runAsync: jest.fn(),
  };
  return { useSQLiteContext: jest.fn(() => database), __mockDatabase: database };
});
jest.mock('@/src/shared/theme/ThemeProvider', () => ({ useAppTheme: jest.fn() }));

jest.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('expo-notifications', () => ({}));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-US' }] }));
jest.mock('uniwind', () => ({
  Uniwind: { setTheme: jest.fn() },
  withUniwind: (component: unknown) => component,
  useCSSVariable: (name: string) =>
    ({
      '--color-daily-accent': '#6C63FF',
      '--color-daily-surface': '#FFFFFF',
      '--color-daily-border-strong': '#E8E6EF',
    })[name],
}));
jest.mock('expo-router', () => {
  const React = jest.requireActual('react') as typeof import('react');
  return {
    router: { navigate: jest.fn(), push: jest.fn() },
    useFocusEffect: (callback: () => void | (() => void)) => React.useEffect(callback, [callback]),
  };
});
jest.mock('@/src/features/habits/data/SQLiteHabitRepository', () => ({
  SQLiteHabitRepository: { create: jest.fn() },
}));

const database = (SQLite as unknown as { __mockDatabase: MockDatabase }).__mockDatabase;
const habitRepository = {
  listAll: jest.fn<() => Promise<readonly Habit[]>>(),
  listCompletions: jest.fn<(habitId: number) => Promise<readonly []>>(),
};
const originalPlatform = Platform.OS;
let savedLanguage: string | null = null;
const setThemePreference = jest.fn<(preference: ThemePreference) => Promise<void>>();

const renderReminderScreen = async () =>
  render(
    <LocaleProvider>
      <ReminderSettingsScreen />
    </LocaleProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  savedLanguage = null;
  setThemePreference.mockReset().mockResolvedValue(undefined);
  jest.mocked(useAppTheme).mockReturnValue({ preference: 'system', setPreference: setThemePreference });
  habitRepository.listAll.mockReset().mockResolvedValue([]);
  habitRepository.listCompletions.mockReset().mockResolvedValue([]);
  jest
    .mocked(SQLiteHabitRepository.create)
    .mockReset()
    .mockResolvedValue(habitRepository as unknown as SQLiteHabitRepository);
  database.getFirstAsync.mockImplementation((query: string) =>
    Promise.resolve(query.includes('app_settings') ? { language: savedLanguage } : null),
  );
  database.runAsync.mockImplementation(async (query: string, ...parameters: unknown[]) => {
    if (query.includes('app_settings')) {
      const value = parameters[0];
      savedLanguage = typeof value === 'string' ? value : null;
    }
    return { changes: 1 };
  });
  jest.spyOn(AndroidReminderScheduler.prototype, 'hasPermission').mockResolvedValue(true);
  jest.spyOn(AndroidReminderScheduler.prototype, 'requestPermission').mockResolvedValue(true);
  jest.spyOn(AndroidReminderScheduler.prototype, 'scheduleDaily').mockResolvedValue('notification-1');
  jest.spyOn(AndroidReminderScheduler.prototype, 'cancel').mockResolvedValue();
});

afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
});

describe('ReminderSettingsScreen', () => {
  it('loads the default disabled preference and exposes accessible controls', async () => {
    const { getByLabelText, queryByRole, getByTestId, getByText, queryByLabelText, queryByText } =
      await renderReminderScreen();

    expect(getByTestId('theme-option-system').props.accessibilityState.selected).toBe(true);
    expect(getByLabelText('Enable daily reminder').props.accessibilityState.checked).toBe(false);
    expect(getByTestId('reminder-enabled-switch').props.trackColorForFalse).toBe('#E8E6EF');
    expect(getByTestId('reminder-enabled-switch').props.trackColorForTrue).toBe('#6C63FF');
    expect(getByTestId('reminder-enabled-switch').props.thumbTintColor).toBe('#FFFFFF');
    expect(getByTestId('reminder-time-picker').props.accessibilityLabel).toBe(
      'Choose reminder time, currently 20:00',
    );
    expect(queryByLabelText('Loading reminder settings')).toBeNull();
    expect(queryByText('MAKE IT YOURS')).toBeNull();
    expect(getByText('Daily reminder')).toBeTruthy();
    expect(queryByRole('button', { name: 'Save reminder' })).toBeNull();
  });

  it('explains and disables daily reminders where Android notifications are unavailable', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const { getByTestId, getByText } = await renderReminderScreen();

    await waitFor(() =>
      expect(getByTestId('reminder-enabled-switch').props.accessibilityState.disabled).toBe(true),
    );
    expect(getByText('Daily reminders are currently available on Android.')).toBeTruthy();
    expect(getByTestId('reminder-time-input').props.editable).toBe(false);
    expect(AndroidReminderScheduler.prototype.hasPermission).not.toHaveBeenCalled();
  });

  it('applies the selected appearance preference', async () => {
    const { getByTestId } = await renderReminderScreen();

    await fireEvent.press(getByTestId('theme-option-system'));
    expect(setThemePreference).toHaveBeenCalledWith('system');
    await fireEvent.press(getByTestId('theme-option-dark'));

    expect(setThemePreference).toHaveBeenLastCalledWith('dark');
  });

  it('uses a 24-hour scrolling picker for the daily reminder on Android', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const { getByTestId, queryByTestId, queryByText } = await renderReminderScreen();

    await waitFor(() =>
      expect(getByTestId('reminder-time-picker').props.accessibilityState.disabled).toBe(false),
    );
    expect(queryByTestId('reminder-time-input')).toBeNull();
    expect(queryByText('⌄')).toBeNull();
    await fireEvent.press(getByTestId('reminder-time-picker'));

    expect(DateTimePickerAndroid.open).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'time',
        display: 'spinner',
        is24Hour: true,
        value: expect.any(Date),
      }),
    );
    const selectedTime = new Date(2026, 11, 12, 21, 15);
    jest
      .mocked(DateTimePickerAndroid.open)
      .mock.calls[0]?.[0].onValueChange?.(
        { nativeEvent: { timestamp: selectedTime.getTime(), utcOffset: 0 } },
        selectedTime,
      );

    await waitFor(() =>
      expect(getByTestId('reminder-time-picker').props.accessibilityLabel).toBe(
        'Choose reminder time, currently 21:15',
      ),
    );
    expect(database.runAsync).toHaveBeenCalledWith(expect.any(String), 0, 21, 15, null);
    expect(AndroidReminderScheduler.prototype.requestPermission).not.toHaveBeenCalled();
  });

  it('summarizes active habit reminders and opens their dedicated manager', async () => {
    const activeHabit: Habit = {
      id: 1,
      title: 'Read',
      description: '',
      emoji: '📖',
      colorHex: '#6C63FF',
      timeOfDay: 'anytime',
      reminderTime: { hour: 8, minute: 30 },
      schedulePeriods: [{ effectiveFrom: '2020-01-01' as DateOnly, scheduledDays: [1, 2, 3, 4, 5] }],
      startsOn: '2020-01-01' as DateOnly,
      inactiveFrom: null,
      createdAt: 1,
    };
    const endedHabit: Habit = {
      ...activeHabit,
      id: 2,
      title: 'Walk',
      inactiveFrom: '2020-01-01' as DateOnly,
    };
    habitRepository.listAll.mockResolvedValue([
      activeHabit,
      endedHabit,
      { ...activeHabit, id: 3, reminderTime: null },
    ]);
    const { getByRole, getByTestId } = await renderReminderScreen();

    await waitFor(() =>
      expect(getByTestId('habit-reminder-count').props.children).toBe('1 habit has a reminder'),
    );
    expect(getByTestId('habit-reminder-occurrence-count')).toBeTruthy();
    expect(habitRepository.listCompletions).toHaveBeenCalledWith(1);
    expect(habitRepository.listCompletions).not.toHaveBeenCalledWith(2);
    await fireEvent.press(getByRole('button', { name: 'Manage habit reminders' }));

    expect(router.push).toHaveBeenCalledWith('/habit-reminders');
  });

  it('explains revoked notification access and links to system settings', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    jest.spyOn(AndroidReminderScheduler.prototype, 'hasPermission').mockResolvedValue(false);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    habitRepository.listAll.mockResolvedValue([
      {
        id: 1,
        title: 'Read',
        description: '',
        emoji: '📖',
        colorHex: '#6C63FF',
        timeOfDay: 'anytime',
        reminderTime: { hour: 8, minute: 30 },
        schedulePeriods: [{ effectiveFrom: '2020-01-01' as DateOnly, scheduledDays: [1, 2, 3, 4, 5] }],
        startsOn: '2020-01-01' as DateOnly,
        inactiveFrom: null,
        createdAt: 1,
      },
    ]);

    const { getByRole, getByText } = await renderReminderScreen();

    await waitFor(() => expect(getByText(/Notifications are off/)).toBeTruthy());
    await fireEvent.press(getByRole('button', { name: 'Open notification settings' }));
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('blocks saving defaults after a failed load and recovers through retry', async () => {
    database.getFirstAsync.mockImplementation((query: string) =>
      query.includes('app_settings')
        ? Promise.resolve({ language: savedLanguage })
        : Promise.reject(new Error('database unavailable')),
    );
    const { getByLabelText, getByRole, getByTestId, queryByTestId } = await renderReminderScreen();

    await waitFor(() =>
      expect(getByTestId('reminder-message').props.children).toBe(
        'Reminder settings could not be loaded. Try again.',
      ),
    );
    expect(getByLabelText('Enable daily reminder').props.accessibilityState.disabled).toBe(true);
    expect(getByTestId('reminder-time-picker').props.accessibilityState.disabled).toBe(true);
    expect(database.runAsync).not.toHaveBeenCalled();

    database.getFirstAsync.mockImplementation((query: string) =>
      Promise.resolve(query.includes('app_settings') ? { language: savedLanguage } : null),
    );
    await fireEvent.press(getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(queryByTestId('reminder-message')).toBeNull());
    expect(getByLabelText('Enable daily reminder').props.accessibilityState.disabled).toBe(false);
    expect(database.runAsync).not.toHaveBeenCalled();
  });

  it('rejects invalid time without persisting or requesting notification permission', async () => {
    const { getByTestId } = await renderReminderScreen();

    await fireEvent.press(getByTestId('reminder-time-picker'));
    jest
      .mocked(DateTimePickerAndroid.open)
      .mock.calls[0]?.[0].onValueChange?.(
        { nativeEvent: { timestamp: Number.NaN, utcOffset: 0 } },
        new Date(Number.NaN),
      );
    await waitFor(() =>
      expect(getByTestId('reminder-message').props.children).toBe(
        'Enter a valid 24-hour time, such as 20:00.',
      ),
    );
    expect(AndroidReminderScheduler.prototype.requestPermission).not.toHaveBeenCalled();
    expect(database.runAsync).not.toHaveBeenCalled();
  });

  it('keeps reminders disabled and explains permission denial', async () => {
    jest.spyOn(AndroidReminderScheduler.prototype, 'requestPermission').mockResolvedValue(false);
    const { getByLabelText, getByTestId } = await renderReminderScreen();

    await fireEvent(getByLabelText('Enable daily reminder'), 'valueChange', true);
    await waitFor(() =>
      expect(getByTestId('reminder-message').props.children).toContain('Permission was not granted'),
    );
    expect(getByLabelText('Enable daily reminder').props.accessibilityState.checked).toBe(false);
    expect(AndroidReminderScheduler.prototype.scheduleDaily).not.toHaveBeenCalled();
    expect(database.runAsync).toHaveBeenCalledWith(expect.any(String), 0, 20, 0, null);
  });

  it('automatically schedules, reschedules and disables the daily reminder', async () => {
    const { getByLabelText, getByTestId } = await renderReminderScreen();

    await fireEvent.press(getByTestId('reminder-time-picker'));
    const selectedTime = new Date(2026, 11, 12, 21, 15);
    jest
      .mocked(DateTimePickerAndroid.open)
      .mock.calls[0]?.[0].onValueChange?.(
        { nativeEvent: { timestamp: selectedTime.getTime(), utcOffset: 0 } },
        selectedTime,
      );
    await waitFor(() => expect(database.runAsync).toHaveBeenCalledWith(expect.any(String), 0, 21, 15, null));
    await fireEvent(getByLabelText('Enable daily reminder'), 'valueChange', true);

    await waitFor(() =>
      expect(getByTestId('reminder-message').props.children).toBe(
        'Daily reminder saved using your device’s local time.',
      ),
    );
    expect(AndroidReminderScheduler.prototype.scheduleDaily).toHaveBeenCalledWith(21, 15, null, 'en');
    expect(database.runAsync).toHaveBeenCalledWith(expect.any(String), 1, 21, 15, 'notification-1');
    expect(getByLabelText('Enable daily reminder').props.accessibilityState.checked).toBe(true);

    await fireEvent.press(getByTestId('reminder-time-picker'));
    const newTime = new Date(2026, 11, 12, 22, 30);
    jest
      .mocked(DateTimePickerAndroid.open)
      .mock.calls.at(-1)?.[0]
      .onValueChange?.({ nativeEvent: { timestamp: newTime.getTime(), utcOffset: 0 } }, newTime);
    await waitFor(() =>
      expect(AndroidReminderScheduler.prototype.scheduleDaily).toHaveBeenLastCalledWith(
        22,
        30,
        'notification-1',
        'en',
      ),
    );
    await waitFor(() =>
      expect(getByTestId('reminder-time-picker').props.accessibilityState.disabled).toBe(false),
    );
    await fireEvent(getByLabelText('Enable daily reminder'), 'valueChange', false);
    expect(AndroidReminderScheduler.prototype.cancel).toHaveBeenCalledWith('notification-1');
    expect(database.runAsync).toHaveBeenLastCalledWith(expect.any(String), 0, 22, 30, null);
  });

  it('keeps the previous time visible when an automatic save fails', async () => {
    const { getByTestId } = await renderReminderScreen();
    database.runAsync.mockRejectedValueOnce(new Error('database unavailable'));
    await fireEvent.press(getByTestId('reminder-time-picker'));
    const selectedTime = new Date(2026, 11, 12, 21, 15);
    jest
      .mocked(DateTimePickerAndroid.open)
      .mock.calls[0]?.[0].onValueChange?.(
        { nativeEvent: { timestamp: selectedTime.getTime(), utcOffset: 0 } },
        selectedTime,
      );

    await waitFor(() =>
      expect(getByTestId('reminder-message').props.children).toContain('could not be saved'),
    );
    expect(getByTestId('reminder-time-picker').props.accessibilityLabel).toBe(
      'Choose reminder time, currently 20:00',
    );
  });

  it('switches the UI language and restores the saved selection after remount', async () => {
    const firstRender = await renderReminderScreen();
    await waitFor(() => expect(firstRender.getByText('Daily reminder')).toBeTruthy());

    await fireEvent.press(firstRender.getByTestId('language-option-it'));
    await waitFor(() => expect(firstRender.getByText('Promemoria quotidiano')).toBeTruthy());
    expect(savedLanguage).toBe('it');
    expect(firstRender.getByTestId('language-option-it').props.accessibilityState.selected).toBe(true);
    firstRender.unmount();

    const restartedRender = await renderReminderScreen();
    await waitFor(() => expect(restartedRender.getByText('Promemoria quotidiano')).toBeTruthy());
    expect(restartedRender.getByTestId('language-option-it').props.accessibilityState.selected).toBe(true);

    await fireEvent.press(restartedRender.getByTestId('language-option-system'));
    await waitFor(() => expect(restartedRender.getByText('Daily reminder')).toBeTruthy());
    expect(savedLanguage).toBeNull();
  });
});
