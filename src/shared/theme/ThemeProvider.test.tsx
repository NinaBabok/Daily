import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SQLite from 'expo-sqlite';
import { Pressable, Text, View } from 'react-native';
import { Uniwind } from 'uniwind';

import { ThemeProvider, useAppTheme } from './ThemeProvider';
import type { ThemePreference } from './themePreference';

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
jest.mock('uniwind', () => ({ Uniwind: { setTheme: jest.fn() } }));

const database = (SQLite as unknown as { __mockDatabase: MockDatabase }).__mockDatabase;
let savedTheme: ThemePreference = 'system';

function ThemePreferenceProbe() {
  const { preference, setPreference } = useAppTheme();
  return (
    <View>
      <Text testID="theme-preference">{preference}</Text>
      <Pressable onPress={() => void setPreference('dark')} testID="select-dark" />
      <Pressable onPress={() => void setPreference('system')} testID="select-system" />
    </View>
  );
}

beforeEach(() => {
  savedTheme = 'system';
  database.getFirstAsync.mockReset().mockImplementation(async () => ({ theme: savedTheme }));
  database.runAsync.mockReset().mockImplementation(async (_query: string, value: unknown) => {
    if (value === 'system' || value === 'light' || value === 'dark') {
      savedTheme = value;
    }
    return { changes: 1 };
  });
  jest.mocked(Uniwind.setTheme).mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('ThemeProvider', () => {
  it('applies and persists theme choices, then restores them on remount', async () => {
    const firstRender = await render(
      <ThemeProvider>
        <ThemePreferenceProbe />
      </ThemeProvider>,
    );
    const { getByTestId, unmount } = firstRender;

    await waitFor(() => expect(getByTestId('theme-preference').props.children).toBe('system'));
    await fireEvent.press(getByTestId('select-dark'));
    await waitFor(() => expect(getByTestId('theme-preference').props.children).toBe('dark'));
    expect(savedTheme).toBe('dark');
    expect(Uniwind.setTheme).toHaveBeenLastCalledWith('dark');
    unmount();

    const restartedRender = await render(
      <ThemeProvider>
        <ThemePreferenceProbe />
      </ThemeProvider>,
    );
    const { getByTestId: getRestartedByTestId, unmount: unmountRestarted } = restartedRender;
    await waitFor(() => expect(getRestartedByTestId('theme-preference').props.children).toBe('dark'));
    expect(Uniwind.setTheme).toHaveBeenLastCalledWith('dark');

    unmountRestarted();
  });
});
