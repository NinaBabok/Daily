import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Keyboard,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { withUniwind } from 'uniwind';
import { useTranslation } from 'react-i18next';

import { AndroidReminderScheduler } from '../data/AndroidReminderScheduler';
import { SQLiteReminderPreferencesRepository } from '../data/SQLiteReminderPreferencesRepository';
import { saveReminder } from '../application/saveReminder';
import {
  DEFAULT_REMINDER_PREFERENCES,
  formatReminderTime,
  parseReminderTime,
  type ReminderPreferences,
} from '../domain/reminderPreferences';
import { APP_LANGUAGES, LANGUAGE_NATIVE_NAMES, type LanguagePreference } from '@/src/shared/i18n/languages';
import { useAppLocale } from '@/src/shared/i18n/LocaleProvider';

const StyledSafeAreaView = withUniwind(SafeAreaView);

export default function ReminderSettingsScreen() {
  const { t } = useTranslation();
  const { language, preference, setPreference } = useAppLocale();
  const database = useSQLiteContext();
  const [preferences, setPreferences] = useState<ReminderPreferences>(() => DEFAULT_REMINDER_PREFERENCES);
  const [savedPreferences, setSavedPreferences] = useState<ReminderPreferences>(
    () => DEFAULT_REMINDER_PREFERENCES,
  );
  const [timeInput, setTimeInput] = useState(() => formatReminderTime(DEFAULT_REMINDER_PREFERENCES));
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const parsedTime = parseReminderTime(timeInput);
  const hasUnsavedChanges =
    !loading &&
    !loadFailed &&
    (!parsedTime ||
      preferences.enabled !== savedPreferences.enabled ||
      parsedTime.hour !== savedPreferences.hour ||
      parsedTime.minute !== savedPreferences.minute);
  const hasUnsavedChangesRef = useRef(hasUnsavedChanges);

  useEffect(() => {
    hasUnsavedChangesRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  const synchronize = useCallback(async () => {
    const repository = new SQLiteReminderPreferencesRepository(database);
    const scheduler = new AndroidReminderScheduler();
    let current = await repository.get();
    let syncMessage: string | null = null;

    if (current.enabled) {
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
  }, [database, language, t]);

  useEffect(() => {
    const syncScreen = () => {
      void synchronize()
        .then(({ preferences: current, message: syncMessage }) => {
          setSavedPreferences(current);
          if (!hasUnsavedChangesRef.current) {
            setPreferences(current);
            setTimeInput(formatReminderTime(current));
          }
          setMessage(syncMessage);
          setLoadFailed(false);
        })
        .catch(() => {
          setMessage(t('settings.loadError'));
          setLoadFailed(true);
        })
        .finally(() => {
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

  const save = async () => {
    if (loading || loadFailed || saving || !hasUnsavedChanges) {
      return;
    }
    const time = parseReminderTime(timeInput);
    if (!time) {
      setMessage(t('settings.invalidTime'));
      return;
    }

    setSaving(true);
    setMessage(null);
    const repository = new SQLiteReminderPreferencesRepository(database);
    const scheduler = new AndroidReminderScheduler();
    try {
      const result = await saveReminder(repository, scheduler, { ...preferences, ...time }, language);
      setPreferences(result.preferences);
      setSavedPreferences(result.preferences);
      setTimeInput(formatReminderTime(result.preferences));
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
      setSaving(false);
    }
  };

  return (
    <StyledSafeAreaView edges={['top']} className="flex-1 bg-daily-background">
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-[22px] pt-4 pb-9"
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-[32px] font-extrabold tracking-[-1px] text-daily-ink-strong">
          {t('settings.title')}
        </Text>
        <Text className="mb-[22px] mt-[5px] text-sm text-daily-subtle">{t('settings.description')}</Text>

        <View className="mb-[14px] rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
          <Text className="text-[17px] font-extrabold text-daily-ink">{t('settings.languageTitle')}</Text>
          <Text className="mb-3 mt-[5px] text-xs text-daily-muted">{t('settings.languageDescription')}</Text>
          <LanguageOption
            testID="language-option-system"
            label={t('settings.systemLanguage', { language: LANGUAGE_NATIVE_NAMES[language] })}
            selected={preference === null}
            onPress={() => void updateLanguage(null, setPreference, t, setMessage)}
          />
          {APP_LANGUAGES.map((appLanguage) => (
            <LanguageOption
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
              accessibilityState={{ checked: preferences.enabled, disabled: loading || loadFailed || saving }}
              testID="reminder-enabled-switch"
              value={preferences.enabled}
              onValueChange={(enabled) => {
                setMessage(null);
                setPreferences((current) => ({ ...current, enabled }));
              }}
              disabled={loading || loadFailed || saving}
            />
          </View>

          <Text className="mb-2 mt-6 text-sm font-semibold text-daily-body">
            {t('settings.reminderTime')}
          </Text>
          <TextInput
            accessibilityLabel={t('settings.reminderTimeLabel')}
            className="rounded-xl border border-daily-border bg-daily-background px-4 py-3 text-base text-daily-ink"
            editable={!loading && !loadFailed && !saving}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            onChangeText={(value) => {
              setMessage(null);
              setTimeInput(value);
            }}
            onSubmitEditing={Keyboard.dismiss}
            placeholder="20:00"
            returnKeyType="done"
            testID="reminder-time-input"
            value={timeInput}
          />
          <Text className="mt-2 text-xs text-daily-muted">{t('settings.localTimeNote')}</Text>

          {hasUnsavedChanges && (
            <Text accessibilityRole="text" className="mt-3 text-xs font-semibold text-daily-accent-dark">
              {t('settings.unsavedChanges')}
            </Text>
          )}

          {loading && (
            <ActivityIndicator accessibilityLabel={t('settings.loadingReminder')} className="mt-4" />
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

          <Pressable
            testID="save-reminder-button"
            accessibilityRole="button"
            accessibilityState={{ disabled: loading || loadFailed || saving || !hasUnsavedChanges }}
            className="mt-6 min-h-12 items-center justify-center rounded-xl bg-daily-accent px-4"
            disabled={loading || loadFailed || saving || !hasUnsavedChanges}
            onPress={() => void save()}
          >
            <Text className="font-bold text-white">
              {saving ? t('settings.saving') : t('settings.saveReminder')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </StyledSafeAreaView>
  );
}

function LanguageOption({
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
