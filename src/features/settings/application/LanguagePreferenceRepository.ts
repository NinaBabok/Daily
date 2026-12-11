import type { LanguagePreference } from '@/src/shared/i18n/languages';

export interface LanguagePreferenceRepository {
  get(): Promise<LanguagePreference>;
  save(preference: LanguagePreference): Promise<void>;
}
