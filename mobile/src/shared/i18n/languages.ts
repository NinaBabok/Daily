export const APP_LANGUAGES = ['hr', 'en', 'fr', 'es', 'it'] as const;

export type AppLanguage = (typeof APP_LANGUAGES)[number];
export type LanguagePreference = AppLanguage | null;

export const LANGUAGE_NATIVE_NAMES: Readonly<Record<AppLanguage, string>> = {
  hr: 'Hrvatski',
  en: 'English',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
};

export function detectAppLanguage(languageTag: string | null | undefined): AppLanguage {
  const baseLanguage = languageTag?.replaceAll('_', '-').split('-')[0]?.toLowerCase();
  return APP_LANGUAGES.find((language) => language === baseLanguage) ?? 'en';
}
