import type { ThemePreference } from '@/src/shared/theme/themePreference';

export interface ThemePreferenceRepository {
  get(): Promise<ThemePreference>;
  save(preference: ThemePreference): Promise<void>;
}
