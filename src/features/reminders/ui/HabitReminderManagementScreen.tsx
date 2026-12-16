import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCSSVariable, withUniwind } from 'uniwind';
import { useTranslation } from 'react-i18next';

import { compareDateOnly, dateOnlyFromLocalDate } from '@/src/features/habits/domain/date';
import { SQLiteHabitRepository } from '@/src/features/habits/data/SQLiteHabitRepository';
import type { Habit, HabitReminderTime } from '@/src/features/habits/domain/types';
import { androidReminderScheduler } from '../data/AndroidReminderScheduler';
import { reconcileHabitReminders } from '../application/reconcileHabitReminders';
import { useAppLocale } from '@/src/shared/i18n/LocaleProvider';
import { formatReminderTime } from '../domain/reminderPreferences';

const StyledSafeAreaView = withUniwind(SafeAreaView);
const DEFAULT_HABIT_REMINDER_TIME: HabitReminderTime = { hour: 9, minute: 0 };

type Feedback = 'permission-denied' | 'save-error' | 'sync-error';

export default function HabitReminderManagementScreen() {
  const { t } = useTranslation();
  const { language } = useAppLocale();
  const database = useSQLiteContext();
  const accentColor = useCSSVariable('--color-daily-accent') ?? '#6C63FF';
  const surfaceColor = useCSSVariable('--color-daily-surface') ?? '#FFFFFF';
  const switchTrackOffColor = useCSSVariable('--color-daily-border-strong') ?? '#E8E6EF';
  const [habits, setHabits] = useState<readonly Habit[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [updatingHabitIds, setUpdatingHabitIds] = useState<ReadonlySet<number>>(() => new Set());
  const [draftReminderTimes, setDraftReminderTimes] = useState<ReadonlyMap<number, HabitReminderTime>>(
    () => new Map(),
  );
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [systemSettingsOpenFailed, setSystemSettingsOpenFailed] = useState(false);

  const loadHabits = useCallback(
    async (isActive: () => boolean = () => true) => {
      try {
        const repository = await SQLiteHabitRepository.create(database);
        const loadedHabits = await repository.listAll();
        if (isActive()) {
          const today = dateOnlyFromLocalDate(new Date());
          setHabits(
            loadedHabits.filter(
              ({ inactiveFrom }) => !inactiveFrom || compareDateOnly(today, inactiveFrom) < 0,
            ),
          );
          setLoadFailed(false);
        }
      } catch {
        if (isActive()) {
          setLoadFailed(true);
        }
      } finally {
        if (isActive()) {
          setLoading(false);
        }
      }
    },
    [database],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadHabits(() => active);
      return () => {
        active = false;
      };
    }, [loadHabits]),
  );

  const saveReminderTime = async (habit: Habit, reminderTime: HabitReminderTime | null) => {
    if (Platform.OS !== 'android' || updatingHabitIds.has(habit.id)) {
      return;
    }

    setFeedback(null);
    setSystemSettingsOpenFailed(false);
    setUpdatingHabitIds((current) => new Set(current).add(habit.id));
    try {
      const repository = await SQLiteHabitRepository.create(database);
      if (reminderTime !== null && !(await androidReminderScheduler.requestPermission(language))) {
        setFeedback('permission-denied');
        return;
      }

      await repository.updateReminderTime(habit.id, reminderTime);
      setHabits((current) =>
        current.map((item) => (item.id === habit.id ? { ...item, reminderTime } : item)),
      );
      setDraftReminderTimes((current) => {
        const next = new Map(current);
        next.delete(habit.id);
        return next;
      });
      try {
        await reconcileHabitReminders(repository, androidReminderScheduler, language, new Date());
      } catch {
        setFeedback('sync-error');
      }
    } catch {
      setFeedback('save-error');
    } finally {
      setUpdatingHabitIds((current) => {
        const next = new Set(current);
        next.delete(habit.id);
        return next;
      });
    }
  };

  const selectReminderTime = (habit: Habit) => {
    const currentTime = draftReminderTimes.get(habit.id) ?? habit.reminderTime;
    if (Platform.OS !== 'android' || !currentTime || updatingHabitIds.has(habit.id)) {
      return;
    }
    const value = new Date();
    value.setHours(currentTime.hour, currentTime.minute, 0, 0);
    DateTimePickerAndroid.open({
      value,
      mode: 'time',
      display: 'spinner',
      is24Hour: true,
      onValueChange: (_event, selectedTime) => {
        if (selectedTime) {
          const reminderTime = {
            hour: selectedTime.getHours(),
            minute: selectedTime.getMinutes(),
          };
          setDraftReminderTimes((current) => {
            const next = new Map(current);
            if (
              reminderTime.hour === habit.reminderTime?.hour &&
              reminderTime.minute === habit.reminderTime?.minute
            ) {
              next.delete(habit.id);
            } else {
              next.set(habit.id, reminderTime);
            }
            return next;
          });
        }
      },
    });
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/settings');
    }
  };

  const androidOnly = Platform.OS !== 'android';

  return (
    <StyledSafeAreaView edges={['top']} className="flex-1 bg-daily-background">
      <ScrollView className="flex-1" contentContainerClassName="px-[22px] pt-4 pb-9">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('details.backLabel')}
          className="mb-4 h-11 w-11 items-center justify-center rounded-full border border-daily-border bg-daily-surface"
          onPress={goBack}
          testID="habit-reminders-back"
        >
          <Text className="text-[26px] leading-7 text-daily-accent-dark">‹</Text>
        </Pressable>
        <Text className="text-[30px] font-extrabold tracking-[-1px] text-daily-ink-strong">
          {t('settings.habitReminderScreenTitle')}
        </Text>
        <Text className="mb-5 mt-[5px] text-sm text-daily-subtle">
          {t('settings.habitReminderScreenDescription')}
        </Text>

        {androidOnly && (
          <Text className="mb-4 rounded-xl bg-daily-accent-soft p-3 text-sm text-daily-accent-dark">
            {t('settings.habitReminderAndroidOnly')}
          </Text>
        )}

        {feedback && (
          <View className="mb-4 rounded-xl bg-daily-danger-surface p-4">
            <Text accessibilityRole="alert" className="text-sm text-daily-danger">
              {t(
                feedback === 'permission-denied'
                  ? 'settings.habitReminderPermissionDenied'
                  : feedback === 'save-error'
                    ? 'settings.habitReminderSaveError'
                    : 'settings.habitReminderSyncError',
              )}
            </Text>
            {feedback === 'permission-denied' && (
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
            )}
            {systemSettingsOpenFailed && (
              <Text accessibilityRole="alert" className="mt-2 text-xs text-daily-danger">
                {t('settings.openNotificationSettingsError')}
              </Text>
            )}
          </View>
        )}

        {loading ? (
          <ActivityIndicator accessibilityLabel={t('settings.loadingHabitReminders')} className="mt-8" />
        ) : loadFailed ? (
          <View className="rounded-[22px] border border-daily-border bg-daily-surface p-5">
            <Text accessibilityRole="alert" className="text-sm text-daily-danger">
              {t('settings.habitReminderLoadError')}
            </Text>
            <Pressable
              accessibilityRole="button"
              className="mt-4 min-h-11 items-center justify-center self-start rounded-xl bg-daily-accent px-4"
              onPress={() => {
                setLoading(true);
                void loadHabits();
              }}
            >
              <Text className="font-bold text-white">{t('settings.retry')}</Text>
            </Pressable>
          </View>
        ) : habits.length === 0 ? (
          <View className="items-center rounded-[24px] border border-daily-border bg-daily-surface px-6 py-8">
            <Text className="text-center text-[17px] font-bold text-daily-ink">
              {t('settings.habitReminderEmpty')}
            </Text>
            <Pressable
              accessibilityRole="button"
              className="mt-5 min-h-11 items-center justify-center rounded-full bg-daily-accent px-5"
              onPress={() => router.navigate('/(tabs)')}
            >
              <Text className="font-bold text-white">{t('today.createHabit')}</Text>
            </Pressable>
          </View>
        ) : (
          <View className="gap-3">
            {habits.map((habit) => {
              const enabled = habit.reminderTime !== null;
              const updating = updatingHabitIds.has(habit.id);
              const draftTime = draftReminderTimes.get(habit.id);
              const selectedTime = draftTime ?? habit.reminderTime;
              const time = selectedTime ? formatReminderTime(selectedTime) : null;
              return (
                <View
                  key={habit.id}
                  className="rounded-[22px] border border-daily-border bg-daily-surface p-4"
                  testID={`habit-reminder-row-${habit.id}`}
                >
                  <View className="flex-row items-center gap-3">
                    <Text className="text-[24px]">{habit.emoji}</Text>
                    <Text numberOfLines={2} className="flex-1 text-[15px] font-bold text-daily-ink">
                      {habit.title}
                    </Text>
                    <Switch
                      accessibilityLabel={t('settings.habitReminderToggle', { title: habit.title })}
                      accessibilityRole="switch"
                      accessibilityState={{
                        checked: enabled,
                        disabled: loading || loadFailed || updating || androidOnly,
                      }}
                      disabled={loading || loadFailed || updating || androidOnly}
                      ios_backgroundColor={switchTrackOffColor}
                      onValueChange={(nextEnabled) => {
                        void saveReminderTime(
                          habit,
                          nextEnabled ? (habit.reminderTime ?? DEFAULT_HABIT_REMINDER_TIME) : null,
                        );
                      }}
                      thumbColor={surfaceColor}
                      trackColor={{ false: switchTrackOffColor, true: accentColor }}
                      testID={`habit-reminder-switch-${habit.id}`}
                      value={enabled}
                    />
                  </View>
                  {enabled && time ? (
                    <View className="mt-3">
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('settings.chooseHabitReminderTime', {
                          title: habit.title,
                          time,
                        })}
                        accessibilityState={{ disabled: updating || androidOnly }}
                        className="min-h-11 items-center justify-center self-stretch rounded-xl bg-daily-background px-3"
                        disabled={updating || androidOnly}
                        onPress={() => selectReminderTime(habit)}
                        testID={`habit-reminder-time-${habit.id}`}
                      >
                        <Text className="text-sm font-semibold text-daily-ink">{time}</Text>
                      </Pressable>
                      {draftTime && (
                        <View className="mt-2 flex-row gap-2">
                          <Pressable
                            accessibilityRole="button"
                            className="min-h-12 items-center justify-center rounded-lg bg-daily-accent px-4"
                            disabled={updating}
                            onPress={() => void saveReminderTime(habit, draftTime)}
                            testID={`habit-reminder-save-${habit.id}`}
                          >
                            <Text className="text-sm font-bold text-white">{t('settings.saveReminder')}</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            className="min-h-12 items-center justify-center rounded-lg bg-daily-background px-4"
                            disabled={updating}
                            onPress={() => {
                              setDraftReminderTimes((current) => {
                                const next = new Map(current);
                                next.delete(habit.id);
                                return next;
                              });
                            }}
                            testID={`habit-reminder-cancel-${habit.id}`}
                          >
                            <Text className="text-sm font-semibold text-daily-ink">{t('today.cancel')}</Text>
                          </Pressable>
                        </View>
                      )}
                    </View>
                  ) : (
                    <Text className="mt-2 text-xs text-daily-muted">{t('settings.habitReminderOff')}</Text>
                  )}
                  {updating && <ActivityIndicator className="mt-2 self-start" />}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </StyledSafeAreaView>
  );
}
