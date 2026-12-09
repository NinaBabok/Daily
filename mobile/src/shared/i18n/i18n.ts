import i18n, { type InitOptions } from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import hr from './locales/hr.json';
import it from './locales/it.json';
import { APP_LANGUAGES, detectAppLanguage, type AppLanguage } from './languages';

const i18nOptions = {
  resources: {
    en: { translation: en },
    hr: { translation: hr },
    fr: { translation: fr },
    es: { translation: es },
    it: { translation: it },
  },
  lng: 'en',
  fallbackLng: 'en',
  supportedLngs: APP_LANGUAGES,
  load: 'languageOnly',
  interpolation: { escapeValue: false },
  returnEmptyString: false,
  react: { useSuspense: false },
} satisfies InitOptions;

export const i18nReady = i18n.use(initReactI18next).init(i18nOptions);

export async function initializeAppLanguage(language: AppLanguage): Promise<void> {
  await i18nReady;
  await i18n.changeLanguage(language);
}

export function languageForPreference(
  preference: AppLanguage | null,
  systemLanguageTag: string,
): AppLanguage {
  return preference ?? detectAppLanguage(systemLanguageTag);
}

export function currentAppLanguage(): AppLanguage {
  return detectAppLanguage(i18n.resolvedLanguage ?? i18n.language);
}

export default i18n;
