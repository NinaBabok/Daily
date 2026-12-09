import type { ReminderPreferences } from '../domain/reminderPreferences';

export interface ReminderPreferencesRepository {
  get(): Promise<ReminderPreferences>;
  save(preferences: ReminderPreferences): Promise<void>;
}
