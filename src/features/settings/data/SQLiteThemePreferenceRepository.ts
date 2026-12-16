import type { SQLiteDatabase } from 'expo-sqlite';

import type { ThemePreferenceRepository } from '../application/ThemePreferenceRepository';
import { THEME_PREFERENCES, type ThemePreference } from '@/src/shared/theme/themePreference';

interface ThemePreferenceRow {
  readonly theme: string;
}

export class SQLiteThemePreferenceRepository implements ThemePreferenceRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async get(): Promise<ThemePreference> {
    const row = await this.database.getFirstAsync<ThemePreferenceRow>(
      'SELECT theme FROM app_settings WHERE id = 1',
    );
    if (!row) {
      return 'system';
    }
    const savedTheme = THEME_PREFERENCES.find((theme) => theme === row.theme);
    if (!savedTheme) {
      throw new Error(`Unsupported saved app theme: ${row.theme}`);
    }
    return savedTheme;
  }

  async save(preference: ThemePreference): Promise<void> {
    const result = await this.database.runAsync('UPDATE app_settings SET theme = ? WHERE id = 1', preference);
    if (result.changes !== 1) {
      throw new Error('Theme preference could not be saved.');
    }
  }
}
