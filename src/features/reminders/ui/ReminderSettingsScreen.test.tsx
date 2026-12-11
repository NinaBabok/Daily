import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SQLite from 'expo-sqlite';
import { Keyboard } from 'react-native';

import { AndroidReminderScheduler } from '../data/AndroidReminderScheduler';
import { LocaleProvider } from '@/src/shared/i18n/LocaleProvider';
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
jest.mock('expo-notifications', () => ({}));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-US' }] }));
jest.mock('uniwind', () => ({ withUniwind: (component: unknown) => component }));

const database = (SQLite as unknown as { __mockDatabase: MockDatabase }).__mockDatabase;
let savedLanguage: string | null = null;

const renderReminderScreen = async () =>
  render(
    <LocaleProvider>
      <ReminderSettingsScreen />
    </LocaleProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  savedLanguage = null;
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
});

describe('ReminderSettingsScreen', () => {
  it('loads the default disabled preference and exposes accessible controls', async () => {
    const { getByLabelText, getByRole, getByText, queryByLabelText, queryByText } =
      await renderReminderScreen();

    expect(getByLabelText('Enable daily reminder').props.accessibilityState.checked).toBe(false);
    expect(getByLabelText('Reminder time').props.value).toBe('20:00');
    expect(queryByLabelText('Loading reminder settings')).toBeNull();
    expect(queryByText('MAKE IT YOURS')).toBeNull();
    expect(getByText('Daily reminder')).toBeTruthy();
    expect(getByRole('button', { name: 'Save reminder' }).props.accessibilityState.disabled).toBe(true);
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
    expect(getByLabelText('Reminder time').props.editable).toBe(false);
    expect(getByRole('button', { name: 'Save reminder' }).props.accessibilityState.disabled).toBe(true);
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
    const { getByLabelText, getByRole, getByTestId } = await renderReminderScreen();

    await fireEvent.changeText(getByLabelText('Reminder time'), '25:00');
    await waitFor(() =>
      expect(getByRole('button', { name: 'Save reminder' }).props.accessibilityState.disabled).toBe(false),
    );
    await fireEvent.press(getByRole('button', { name: 'Save reminder' }));

    expect(getByTestId('reminder-message').props.children).toBe('Enter a valid 24-hour time, such as 20:00.');
    expect(AndroidReminderScheduler.prototype.requestPermission).not.toHaveBeenCalled();
    expect(database.runAsync).not.toHaveBeenCalled();
  });

  it('keeps reminders disabled and explains permission denial', async () => {
    jest.spyOn(AndroidReminderScheduler.prototype, 'requestPermission').mockResolvedValue(false);
    const { getByLabelText, getByRole, getByTestId } = await renderReminderScreen();

    await fireEvent(getByLabelText('Enable daily reminder'), 'valueChange', true);
    await waitFor(() =>
      expect(getByRole('button', { name: 'Save reminder' }).props.accessibilityState.disabled).toBe(false),
    );
    await fireEvent.press(getByRole('button', { name: 'Save reminder' }));

    await waitFor(() =>
      expect(getByTestId('reminder-message').props.children).toContain('Permission was not granted'),
    );
    expect(getByLabelText('Enable daily reminder').props.accessibilityState.checked).toBe(false);
    expect(AndroidReminderScheduler.prototype.scheduleDaily).not.toHaveBeenCalled();
    expect(database.runAsync).toHaveBeenCalledWith(expect.any(String), 0, 20, 0, null);
  });

  it('saves the selected local time and schedules a daily reminder', async () => {
    const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss');
    const { getByLabelText, getByRole, getByTestId } = await renderReminderScreen();

    const timeInput = getByLabelText('Reminder time');
    expect(timeInput.props.returnKeyType).toBe('done');
    await fireEvent(timeInput, 'submitEditing');
    expect(dismissKeyboard).toHaveBeenCalledTimes(1);

    await fireEvent.changeText(timeInput, '21:15');
    await fireEvent(getByLabelText('Enable daily reminder'), 'valueChange', true);
    await waitFor(() =>
      expect(getByRole('button', { name: 'Save reminder' }).props.accessibilityState.disabled).toBe(false),
    );
    await fireEvent.press(getByRole('button', { name: 'Save reminder' }));

    await waitFor(() =>
      expect(getByTestId('reminder-message').props.children).toBe(
        'Daily reminder saved using your device’s local time.',
      ),
    );
    expect(AndroidReminderScheduler.prototype.scheduleDaily).toHaveBeenCalledWith(21, 15, null, 'en');
    expect(database.runAsync).toHaveBeenCalledWith(expect.any(String), 1, 21, 15, 'notification-1');
    expect(getByLabelText('Enable daily reminder').props.accessibilityState.checked).toBe(true);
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
