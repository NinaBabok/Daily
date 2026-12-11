import type { SQLiteDatabase } from 'expo-sqlite';

import type { LanguagePreferenceRepository } from '../application/LanguagePreferenceRepository';
import { APP_LANGUAGES, type LanguagePreference } from '@/src/shared/i18n/languages';

interface LanguagePreferenceRow {
  readonly language: string | null;
}

export class SQLiteLanguagePreferenceRepository implements LanguagePreferenceRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async get(): Promise<LanguagePreference> {
    const row = await this.database.getFirstAsync<LanguagePreferenceRow>(
      'SELECT language FROM app_settings WHERE id = 1',
    );
    if (!row || row.language === null) {
      return null;
    }
    const savedLanguage = APP_LANGUAGES.find((language) => language === row.language);
    if (!savedLanguage) {
      throw new Error(`Unsupported saved app language: ${row.language}`);
    }
    return savedLanguage;
  }

  async save(preference: LanguagePreference): Promise<void> {
    const result = await this.database.runAsync(
      'UPDATE app_settings SET language = ? WHERE id = 1',
      preference,
    );
    if (result.changes !== 1) {
      throw new Error('Language preference could not be saved.');
    }
  }
}
