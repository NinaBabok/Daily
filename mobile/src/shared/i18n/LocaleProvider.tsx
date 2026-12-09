import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import * as Localization from 'expo-localization';

import { SQLiteLanguagePreferenceRepository } from '@/src/features/settings/data/SQLiteLanguagePreferenceRepository';
import { initializeAppLanguage, languageForPreference } from './i18n';
import type { AppLanguage, LanguagePreference } from './languages';
import { detectAppLanguage } from './languages';

interface LocaleContextValue {
  readonly language: AppLanguage;
  readonly preference: LanguagePreference;
  readonly setPreference: (preference: LanguagePreference) => Promise<void>;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: Readonly<{ children: ReactNode }>) {
  const database = useSQLiteContext();
  const [savedPreference, setSavedPreference] = useState<LanguagePreference>(null);
  const [language, setLanguage] = useState<AppLanguage>(() =>
    detectAppLanguage(Localization.getLocales()[0]?.languageTag),
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const repository = new SQLiteLanguagePreferenceRepository(database);
    void repository
      .get()
      .catch(() => null)
      .then(async (savedPreference) => {
        if (!active) {
          return;
        }
        const detected = languageForPreference(
          savedPreference,
          Localization.getLocales()[0]?.languageTag ?? 'en',
        );
        await initializeAppLanguage(detected);
        if (active) {
          setDocumentLanguage(detected);
          setSavedPreference(savedPreference);
          setLanguage(detected);
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [database]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && savedPreference === null) {
        const detected = detectAppLanguage(Localization.getLocales()[0]?.languageTag);
        setDocumentLanguage(detected);
        setLanguage(detected);
        void initializeAppLanguage(detected);
      }
    });
    return () => subscription.remove();
  }, [ready, savedPreference]);

  const setPreference = useCallback(
    async (nextPreference: LanguagePreference) => {
      const previousPreference = savedPreference;
      const previousLanguage = language;
      const nextLanguage = languageForPreference(
        nextPreference,
        Localization.getLocales()[0]?.languageTag ?? 'en',
      );
      setSavedPreference(nextPreference);
      setLanguage(nextLanguage);
      try {
        await initializeAppLanguage(nextLanguage);
        setDocumentLanguage(nextLanguage);
        await new SQLiteLanguagePreferenceRepository(database).save(nextPreference);
      } catch (error) {
        setSavedPreference(previousPreference);
        setLanguage(previousLanguage);
        await initializeAppLanguage(previousLanguage);
        setDocumentLanguage(previousLanguage);
        throw error;
      }
    },
    [database, language, savedPreference],
  );

  const value = useMemo(
    () => ({ language, preference: savedPreference, setPreference }),
    [language, savedPreference, setPreference],
  );
  return ready ? <LocaleContext value={value}>{children}</LocaleContext> : null;
}

function setDocumentLanguage(language: AppLanguage) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.lang = language;
  }
}

export function useAppLocale(): LocaleContextValue {
  const context = use(LocaleContext);
  if (!context) {
    throw new Error('useAppLocale must be used within LocaleProvider.');
  }
  return context;
}
