import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { Uniwind } from 'uniwind';

import { SQLiteThemePreferenceRepository } from '@/src/features/settings/data/SQLiteThemePreferenceRepository';
import type { ThemePreference } from './themePreference';

interface ThemeContextValue {
  readonly preference: ThemePreference;
  readonly setPreference: (preference: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: Readonly<{ children: ReactNode }>) {
  const database = useSQLiteContext();
  const [savedPreference, setSavedPreference] = useState<ThemePreference>('system');
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<Error | null>(null);

  useEffect(() => {
    let active = true;
    void new SQLiteThemePreferenceRepository(database)
      .get()
      .then((savedPreference) => {
        if (active) {
          Uniwind.setTheme(savedPreference);
          setSavedPreference(savedPreference);
          setReady(true);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error : new Error('Theme preferences could not be loaded.'));
        }
      });
    return () => {
      active = false;
    };
  }, [database]);

  const setPreference = useCallback(
    async (nextPreference: ThemePreference) => {
      const previousPreference = savedPreference;
      setSavedPreference(nextPreference);
      Uniwind.setTheme(nextPreference);
      try {
        await new SQLiteThemePreferenceRepository(database).save(nextPreference);
      } catch (error) {
        setSavedPreference(previousPreference);
        Uniwind.setTheme(previousPreference);
        throw error;
      }
    },
    [database, savedPreference],
  );

  const value = useMemo(
    () => ({ preference: savedPreference, setPreference }),
    [savedPreference, setPreference],
  );

  if (loadError) {
    throw loadError;
  }

  return ready ? <ThemeContext value={value}>{children}</ThemeContext> : null;
}

export function useAppTheme(): ThemeContextValue {
  const context = use(ThemeContext);
  if (!context) {
    throw new Error('useAppTheme must be used within ThemeProvider.');
  }
  return context;
}
