import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Pressable,
  Platform,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useCSSVariable, withUniwind } from 'uniwind';
import { useTranslation } from 'react-i18next';
import { router, useFocusEffect } from 'expo-router';

import { compareDateOnly, dateOnlyFromLocalDate } from '@/src/features/habits/domain/date';
import { buildUpcomingHabitReminderOccurrences } from '@/src/features/habits/domain/reminderSchedule';
import { SQLiteHabitRepository } from '@/src/features/habits/data/SQLiteHabitRepository';
import { AndroidReminderScheduler } from '../data/AndroidReminderScheduler';
import { SQLiteReminderPreferencesRepository } from '../data/SQLiteReminderPreferencesRepository';
import { saveReminder } from '../application/saveReminder';
import {
  DEFAULT_REMINDER_PREFERENCES,
  formatReminderTime,
  type ReminderPreferences,
} from '../domain/reminderPreferences';
import { APP_LANGUAGES, LANGUAGE_NATIVE_NAMES, type LanguagePreference } from '@/src/shared/i18n/languages';
import { useAppLocale } from '@/src/shared/i18n/LocaleProvider';
import { useAppTheme } from '@/src/shared/theme/ThemeProvider';
import type { ThemePreference } from '@/src/shared/theme/themePreference';

const StyledSafeAreaView = withUniwind(SafeAreaView);

export default function ReminderSettingsScreen() {
  const { t } = useTranslation();
  const { language, preference, setPreference } = useAppLocale();
  const { preference: themePreference, setPreference: setThemePreference } = useAppTheme();
  const androidRemindersAvailable = Platform.OS === 'android';
  const accentColor = useCSSVariable('--color-daily-accent') ?? '#6C63FF';
  const surfaceColor = useCSSVariable('--color-daily-surface') ?? '#FFFFFF';
  const switchTrackOffColor = useCSSVariable('--color-daily-border-strong') ?? '#E8E6EF';
  const database = useSQLiteContext();
  const [preferences, setPreferences] = useState<ReminderPreferences>(() => DEFAULT_REMINDER_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [themeMessage, setThemeMessage] = useState<string | null>(null);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [habitReminderCount, setHabitReminderCount] = useState<number | null>(null);
  const [habitReminderOccurrenceCount, setHabitReminderOccurrenceCount] = useState<number | null>(null);
  const [habitReminderSummaryFailed, setHabitReminderSummaryFailed] = useState(false);
  const [habitReminderPermissionGranted, setHabitReminderPermissionGranted] = useState<boolean | null>(null);
  const [systemSettingsOpenFailed, setSystemSettingsOpenFailed] = useState(false);
  const formattedTime = formatReminderTime(preferences);
  const controlsDisabled = !androidRemindersAvailable || loading || loadFailed || saving;
  const reminderOperation = useRef(false);
  const scrollView = useRef<ComponentRef<typeof ScrollView>>(null);

  useFocusEffect(
    useCallback(() => {
      scrollView.current?.scrollTo({ y: 0, animated: false });
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const loadHabitReminderSummary = async () => {
        try {
          const repository = await SQLiteHabitRepository.create(database);
          const habits = await repository.listAll();
          const today = dateOnlyFromLocalDate(new Date());
          const reminderHabits = habits.filter(
            (habit) =>
              habit.reminderTime !== null &&
              (!habit.inactiveFrom || compareDateOnly(today, habit.inactiveFrom) < 0),
          );
          const count = reminderHabits.length;
          const completions = await Promise.all(
            reminderHabits.map((habit) => repository.listCompletions(habit.id)),
          );
          const occurrenceCount = buildUpcomingHabitReminderOccurrences(
            reminderHabits,
            completions.flat(),
            new Date(),
          ).length;
          const permissionGranted =
            count > 0 && Platform.OS === 'android'
              ? await new AndroidReminderScheduler().hasPermission()
              : null;
          if (active) {
            setHabitReminderCount(count);
            setHabitReminderOccurrenceCount(occurrenceCount);
            setHabitReminderSummaryFailed(false);
            setHabitReminderPermissionGranted(permissionGranted);
            setSystemSettingsOpenFailed(false);
          }
        } catch {
          if (active) {
            setHabitReminderSummaryFailed(true);
          }
        }
      };
      void loadHabitReminderSummary();
      return () => {
        active = false;
      };
    }, [database]),
  );

  const synchronize = useCallback(async () => {
    const repository = new SQLiteReminderPreferencesRepository(database);
    let current = await repository.get();
    let syncMessage: string | null = null;

    if (current.enabled && androidRemindersAvailable) {
      const scheduler = new AndroidReminderScheduler();
      if (!(await scheduler.hasPermission())) {
        await scheduler.cancel(current.notificationId).catch(() => undefined);
        current = { ...current, enabled: false, notificationId: null };
        await repository.save(current);
        syncMessage = t('settings.notificationsOff');
      } else {
        const notificationId = await scheduler.scheduleDaily(
          current.hour,
          current.minute,
          current.notificationId,
          language,
        );
        const updated = { ...current, notificationId };
        try {
          await repository.save(updated);
        } catch (error) {
          await scheduler.cancel(notificationId).catch(() => undefined);
          throw error;
        }
        if (current.notificationId !== notificationId) {
          await scheduler.cancel(current.notificationId).catch(() => undefined);
        }
        current = updated;
      }
    }

    return { preferences: current, message: syncMessage };
  }, [androidRemindersAvailable, database, language, t]);

  useEffect(() => {
    const syncScreen = () => {
      if (reminderOperation.current) {
        return;
      }
      reminderOperation.current = true;
      setLoading(true);
      void synchronize()
        .then(({ preferences: current, message: syncMessage }) => {
          setPreferences(current);
          const loadError = t('settings.loadError');
          setMessage((previous) => syncMessage ?? (previous === loadError ? null : previous));
          setLoadFailed(false);
        })
        .catch(() => {
          setMessage(t('settings.loadError'));
          setLoadFailed(true);
        })
        .finally(() => {
          reminderOperation.current = false;
          setLoading(false);
        });
    };
    syncScreen();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncScreen();
      }
    });
    return () => subscription.remove();
  }, [retryAttempt, synchronize, t]);

  const save = async (next: ReminderPreferences) => {
    if (
      controlsDisabled ||
      reminderOperation.current ||
      (next.enabled === preferences.enabled &&
        next.hour === preferences.hour &&
        next.minute === preferences.minute)
    ) {
      return;
    }

    reminderOperation.current = true;
    setSaving(true);
    setMessage(null);
    const repository = new SQLiteReminderPreferencesRepository(database);
    const scheduler = new AndroidReminderScheduler();
    try {
      const result = await saveReminder(repository, scheduler, next, language);
      setPreferences(result.preferences);
      setMessage(
        result.status === 'permission-denied'
          ? t('settings.permissionDenied')
          : result.status === 'disabled'
            ? t('settings.savedOff')
            : t('settings.savedOn'),
      );
    } catch {
      setMessage(t('settings.saveError'));
    } finally {
      reminderOperation.current = false;
      setSaving(false);
    }
  };

  return (
    <StyledSafeAreaView edges={['top']} className="flex-1 bg-daily-background">
      <ScrollView
        ref={scrollView}
        className="flex-1"
        contentContainerClassName="px-[22px] pt-4 pb-9"
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-[32px] font-extrabold tracking-[-1px] text-daily-ink-strong">
          {t('settings.title')}
        </Text>
        <Text className="mb-[22px] mt-[5px] text-sm text-daily-subtle">{t('settings.description')}</Text>

        <View className="mb-[14px] rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
          <Text className="text-[17px] font-extrabold text-daily-ink">{t('settings.appearanceTitle')}</Text>
          <Text className="mb-3 mt-[5px] text-xs text-daily-muted">
            {t('settings.appearanceDescription')}
          </Text>
          <PreferenceOption
            testID="theme-option-system"
            label={t('settings.themeSystem')}
            selected={themePreference === 'system'}
            onPress={() => void updateTheme('system', setThemePreference, t, setThemeMessage)}
          />
          <PreferenceOption
            testID="theme-option-light"
            label={t('settings.themeLight')}
            selected={themePreference === 'light'}
            onPress={() => void updateTheme('light', setThemePreference, t, setThemeMessage)}
          />
          <PreferenceOption
            testID="theme-option-dark"
            label={t('settings.themeDark')}
            selected={themePreference === 'dark'}
            onPress={() => void updateTheme('dark', setThemePreference, t, setThemeMessage)}
          />
          {!!themeMessage && (
            <Text accessibilityRole="alert" className="mt-3 text-sm text-daily-danger">
              {themeMessage}
            </Text>
          )}
        </View>

        <View className="mb-[14px] rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
          <Text className="text-[17px] font-extrabold text-daily-ink">{t('settings.languageTitle')}</Text>
          <Text className="mb-3 mt-[5px] text-xs text-daily-muted">{t('settings.languageDescription')}</Text>
          <PreferenceOption
            testID="language-option-system"
            label={t('settings.systemLanguage', { language: LANGUAGE_NATIVE_NAMES[language] })}
            selected={preference === null}
            onPress={() => void updateLanguage(null, setPreference, t, setMessage)}
          />
          {APP_LANGUAGES.map((appLanguage) => (
            <PreferenceOption
              key={appLanguage}
              testID={`language-option-${appLanguage}`}
              label={LANGUAGE_NATIVE_NAMES[appLanguage]}
              selected={preference === appLanguage}
              onPress={() => void updateLanguage(appLanguage, setPreference, t, setMessage)}
            />
          ))}
        </View>

        <View className="rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
          <View className="flex-row items-center justify-between gap-4">
            <View className="flex-1">
              <Text className="text-[17px] font-extrabold text-daily-ink">{t('settings.dailyReminder')}</Text>
              <Text className="mt-[5px] text-xs text-daily-muted">{t('settings.reminderDescription')}</Text>
            </View>
            <Switch
              accessibilityLabel={t('settings.enableReminder')}
              accessibilityRole="switch"
              accessibilityState={{
                checked: preferences.enabled,
                disabled: controlsDisabled,
              }}
              ios_backgroundColor={switchTrackOffColor}
              thumbColor={surfaceColor}
              trackColor={{ false: switchTrackOffColor, true: accentColor }}
              testID="reminder-enabled-switch"
              value={preferences.enabled}
              onValueChange={(enabled) => void save({ ...preferences, enabled })}
              disabled={controlsDisabled}
            />
          </View>
          {!androidRemindersAvailable && (
            <Text className="mt-3 text-xs leading-5 text-daily-muted">
              {t('settings.androidRemindersOnly')}
            </Text>
          )}

          <Text className="mb-2 mt-6 text-sm font-semibold text-daily-body">
            {t('settings.reminderTime')}
          </Text>
          {Platform.OS === 'android' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('settings.chooseReminderTime', { time: formattedTime })}
              accessibilityState={{ disabled: controlsDisabled }}
              className="min-h-[52px] flex-row items-center rounded-xl border border-daily-border bg-daily-background px-4"
              disabled={controlsDisabled}
              onPress={() => {
                const value = new Date();
                value.setHours(preferences.hour, preferences.minute, 0, 0);
                DateTimePickerAndroid.open({
                  value,
                  mode: 'time',
                  display: 'spinner',
                  is24Hour: true,
                  onValueChange: (_event, selectedTime) => {
                    if (!Number.isFinite(selectedTime.getTime())) {
                      setMessage(t('settings.invalidTime'));
                      return;
                    }
                    void save({
                      ...preferences,
                      hour: selectedTime.getHours(),
                      minute: selectedTime.getMinutes(),
                    });
                  },
                });
              }}
              testID="reminder-time-picker"
            >
              <Text className="text-base font-semibold text-daily-ink">{formattedTime}</Text>
            </Pressable>
          ) : (
            <TextInput
              accessibilityLabel={t('settings.reminderTimeLabel')}
              className="rounded-xl border border-daily-border bg-daily-background px-4 py-3 text-base text-daily-ink"
              editable={false}
              testID="reminder-time-input"
              value={formattedTime}
            />
          )}
          <Text className="mt-2 text-xs text-daily-muted">{t('settings.localTimeNote')}</Text>

          {(loading || saving) && (
            <ActivityIndicator
              accessibilityLabel={t(saving ? 'settings.saving' : 'settings.loadingReminder')}
              className="mt-4"
            />
          )}
          {!!message && (
            <View className="mt-4 rounded-xl bg-daily-background p-4">
              <Text accessibilityRole="alert" className="text-sm text-daily-ink" testID="reminder-message">
                {message}
              </Text>
              {loadFailed && (
                <Pressable
                  accessibilityRole="button"
                  className="mt-3 min-h-11 items-center justify-center rounded-xl bg-daily-accent px-4"
                  onPress={() => {
                    setLoading(true);
                    setMessage(null);
                    setRetryAttempt((attempt) => attempt + 1);
                  }}
                >
                  <Text className="font-bold text-white">{t('settings.retry')}</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>

        <View className="mt-[14px] rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
          <Text className="text-[17px] font-extrabold text-daily-ink">
            {t('settings.habitRemindersTitle')}
          </Text>
          <Text className="mb-3 mt-[5px] text-xs leading-5 text-daily-muted">
            {t('settings.habitRemindersDescription')}
          </Text>
          {habitReminderSummaryFailed ? (
            <Text accessibilityRole="alert" className="text-sm text-daily-danger">
              {t('settings.habitRemindersLoadError')}
            </Text>
          ) : habitReminderCount === null ? (
            <ActivityIndicator
              accessibilityLabel={t('settings.loadingHabitReminders')}
              className="self-start"
            />
          ) : (
            <View>
              <Text className="text-sm font-semibold text-daily-body" testID="habit-reminder-count">
                {t('settings.habitReminderCount', {
                  count: habitReminderCount,
                  formattedCount: new Intl.NumberFormat(language).format(habitReminderCount),
                })}
              </Text>
              <Text className="mt-1 text-xs text-daily-muted" testID="habit-reminder-occurrence-count">
                {t('settings.habitReminderOccurrences', {
                  count: habitReminderOccurrenceCount ?? 0,
                  formattedCount: new Intl.NumberFormat(language).format(habitReminderOccurrenceCount ?? 0),
                })}
              </Text>
            </View>
          )}
          {habitReminderCount !== null &&
            habitReminderCount > 0 &&
            habitReminderPermissionGranted === false && (
              <View className="mt-3 rounded-xl bg-daily-danger-surface p-3">
                <Text accessibilityRole="alert" className="text-sm text-daily-danger">
                  {t('settings.habitRemindersPermissionOff')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  className="mt-2 min-h-12 items-center justify-center self-start rounded-lg bg-daily-surface px-3"
                  onPress={() => {
                    void Linking.openSettings().catch(() => setSystemSettingsOpenFailed(true));
                  }}
                >
                  <Text className="text-sm font-bold text-daily-accent-dark">
                    {t('settings.openNotificationSettings')}
                  </Text>
                </Pressable>
                {systemSettingsOpenFailed && (
                  <Text accessibilityRole="alert" className="mt-2 text-xs text-daily-danger">
                    {t('settings.openNotificationSettingsError')}
                  </Text>
                )}
              </View>
            )}
          <Pressable
            accessibilityRole="button"
            className="mt-4 min-h-11 items-center justify-center self-start rounded-xl bg-daily-accent-soft px-4"
            onPress={() => router.push('/habit-reminders')}
            testID="manage-habit-reminders"
          >
            <Text className="font-bold text-daily-accent-dark">{t('settings.manageHabitReminders')}</Text>
          </Pressable>
        </View>
        <View className="mt-[14px] rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
          <Text accessibilityRole="header" className="text-[17px] font-extrabold text-daily-ink">
            {t('settings.privacyTitle')}
          </Text>
          <Text className="mt-2 text-sm leading-6 text-daily-body">{t('settings.privacyPolicy')}</Text>
        </View>
      </ScrollView>
    </StyledSafeAreaView>
  );
}

function PreferenceOption({
  testID,
  label,
  selected,
  onPress,
}: Readonly<{
  testID: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}>) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      className="min-h-11 flex-row items-center justify-between border-t border-daily-divider py-2"
    >
      <Text className="text-sm font-semibold text-daily-body">{label}</Text>
      {selected && <Text className="font-bold text-daily-accent">✓</Text>}
    </Pressable>
  );
}

async function updateLanguage(
  preference: LanguagePreference,
  setPreference: (preference: LanguagePreference) => Promise<void>,
  translate: (key: string) => string,
  setMessage: (message: string | null) => void,
) {
  try {
    await setPreference(preference);
    setMessage(null);
  } catch {
    setMessage(translate('settings.languageSaveError'));
  }
}

async function updateTheme(
  preference: ThemePreference,
  setPreference: (preference: ThemePreference) => Promise<void>,
  translate: (key: string) => string,
  setMessage: (message: string | null) => void,
) {
  try {
    await setPreference(preference);
    setMessage(null);
  } catch {
    setMessage(translate('settings.themeSaveError'));
  }
}
