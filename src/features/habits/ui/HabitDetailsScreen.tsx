import { useEffect, useState } from 'react';
import { Alert, ActivityIndicator, FlatList, Platform, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCSSVariable, withUniwind } from 'uniwind';
import { useTranslation } from 'react-i18next';

import { calculateStreaks, getDailyTarget, getScheduledDaysOn, validateHabitDraft } from '../domain/rules';
import { addDays, compareDateOnly } from '../domain/date';
import type { Habit, HabitCompletion, HabitDraft } from '../domain/types';
import { saveHabit } from '../application/useCases';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import { reconcileHabitReminders } from '@/src/features/reminders/application/reconcileHabitReminders';
import { androidReminderScheduler } from '@/src/features/reminders/data/AndroidReminderScheduler';
import { useToday } from '@/src/shared/hooks/useToday';
import { detectAppLanguage } from '@/src/shared/i18n/languages';
import { UiIcon } from '@/src/shared/ui/UiIcon';
import { currentTimestamp } from '@/src/shared/time/systemClock';
import { HabitEditorDialog } from './HabitEditorDialog';
import { formatDateOnly } from './DateSelectorStrip';
import { formatReminderTime } from '@/src/features/reminders/domain/reminderPreferences';
import { formatScheduledDays } from './formatScheduledDays';
import { localizeHabitError } from './localizeHabitError';

const StyledSafeAreaView = withUniwind(SafeAreaView);
const emptyDraft: HabitDraft = {
  title: '',
  description: '',
  emoji: '✨',
  colorHex: '#6C63FF',
  timesOfDay: [],
  scheduledDays: [0, 1, 2, 3, 4, 5, 6],
  reminderTime: null,
};

export default function HabitDetailsScreen() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const appLanguage = detectAppLanguage(language);
  const { habitId: rawHabitId } = useLocalSearchParams<{ habitId: string }>();
  const database = useSQLiteContext();
  const today = useToday();
  const accentColor = useCSSVariable('--color-daily-accent');
  const backIconColor = useCSSVariable('--color-daily-accent-dark');
  const habitId = Number(rawHabitId);
  const validHabitId = Number.isSafeInteger(habitId) && habitId > 0;
  const [loadState, setLoadState] = useState<
    | { readonly status: 'loading' }
    | { readonly status: 'failed' }
    | { readonly status: 'not-found' }
    | { readonly status: 'ready'; readonly habit: Habit; readonly completions: readonly HabitCompletion[] }
  >({ status: 'loading' });
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [draft, setDraft] = useState<HabitDraft>(emptyDraft);
  const [editingBaseline, setEditingBaseline] = useState<HabitDraft | null>(null);
  const [formError, setFormError] = useState('');
  const [formErrorField, setFormErrorField] = useState<keyof HabitDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [editorVisible, setEditorVisible] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (!validHabitId) {
      return;
    }

    void SQLiteHabitRepository.create(database)
      .then(async (repository) => {
        const habits = await repository.listAll();
        const selectedHabit = habits.find((item) => item.id === habitId) ?? null;
        const history = selectedHabit ? await repository.listCompletions(selectedHabit.id) : [];
        if (mounted) {
          setLoadState(
            selectedHabit
              ? { status: 'ready', habit: selectedHabit, completions: history }
              : { status: 'not-found' },
          );
        }
      })
      .catch(() => {
        if (mounted) {
          setLoadState({ status: 'failed' });
        }
      });

    return () => {
      mounted = false;
    };
  }, [database, habitId, retryAttempt, validHabitId]);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const habit = loadState.status === 'ready' ? loadState.habit : null;
  const completions = loadState.status === 'ready' ? loadState.completions : [];
  const canEditHabit =
    habit !== null &&
    compareDateOnly(today, habit.startsOn) >= 0 &&
    (!habit.inactiveFrom || compareDateOnly(today, habit.inactiveFrom) < 0);
  const history = completions
    .filter(({ date }) => !habit?.inactiveFrom || date < habit.inactiveFrom)
    .reverse();
  const scheduleDate =
    habit?.inactiveFrom && compareDateOnly(today, habit.inactiveFrom) >= 0
      ? addDays(habit.inactiveFrom, -1)
      : today;
  const streaks = habit
    ? calculateStreaks(
        habit.schedulePeriods,
        completions.map(({ date }) => date),
        today,
        today,
        habit.startsOn,
        habit.inactiveFrom,
      )
    : null;

  const discardEditor = () => {
    setEditorVisible(false);
    setEditingBaseline(null);
    setDraft(emptyDraft);
    setFormError('');
    setFormErrorField(null);
  };

  const openEditor = () => {
    if (!habit || !canEditHabit) {
      return;
    }
    const initialEditorDraft: HabitDraft = {
      title: habit.title,
      description: habit.description,
      emoji: habit.emoji,
      colorHex: habit.colorHex,
      timesOfDay: habit.timesOfDay,
      scheduledDays: getScheduledDaysOn(habit.schedulePeriods, scheduleDate),
      dailyTarget: getDailyTarget(habit, scheduleDate),
      reminderTime: habit.reminderTime,
    };
    setDraft(initialEditorDraft);
    setEditingBaseline(initialEditorDraft);
    setFormError('');
    setFormErrorField(null);
    setEditorVisible(true);
  };

  const closeEditor = () => {
    if (saving) {
      return;
    }
    const hasChanges =
      editingBaseline !== null &&
      Object.keys(editingBaseline).some(
        (key) => draft[key as keyof HabitDraft] !== editingBaseline[key as keyof HabitDraft],
      );
    if (hasChanges) {
      Alert.alert(t('editor.discardTitle'), t('editor.discardMessage'), [
        { text: t('editor.keepEditing'), style: 'cancel' },
        { text: t('editor.discardChanges'), style: 'destructive', onPress: discardEditor },
      ]);
      return;
    }
    discardEditor();
  };

  const saveEditedHabit = async () => {
    if (!habit || !canEditHabit) {
      return;
    }
    const validation = validateHabitDraft(draft);
    if (!validation.valid) {
      const firstError = Object.entries(validation.errors)[0] as [keyof HabitDraft, string] | undefined;
      setFormErrorField(firstError?.[0] ?? null);
      setFormError(localizeHabitError(firstError?.[1] ?? t('today.saveValidation'), t, language));
      return;
    }

    setSaving(true);
    setFormError('');
    setFormErrorField(null);
    let reminderPermissionGranted = true;
    let draftToSave = draft;
    try {
      if (draft.reminderTime !== null && Platform.OS === 'android') {
        try {
          reminderPermissionGranted = await androidReminderScheduler.requestPermission(appLanguage);
        } catch {
          reminderPermissionGranted = false;
        }
        if (!reminderPermissionGranted) {
          draftToSave = { ...draft, reminderTime: null };
        }
      }

      const repository = await SQLiteHabitRepository.create(database);
      const result = await saveHabit(repository, draftToSave, currentTimestamp(), scheduleDate, habit.id);
      if (!result.ok) {
        const firstError = Object.entries(result.errors)[0] as [keyof HabitDraft, string] | undefined;
        setFormErrorField(firstError?.[0] ?? null);
        setFormError(localizeHabitError(firstError?.[1] ?? t('today.saveValidation'), t, language));
        return;
      }

      setLoadState((current) => (current.status === 'ready' ? { ...current, habit: result.habit } : current));
      if (Platform.OS === 'android') {
        try {
          await reconcileHabitReminders(repository, androidReminderScheduler, appLanguage, new Date());
        } catch {
          Alert.alert(t('today.reminderSyncError'));
        }
      }
      discardEditor();
      if (!reminderPermissionGranted) {
        Alert.alert(t('editor.reminderPermissionTitle'), t('editor.reminderPermissionDenied'));
      }
    } catch {
      setFormErrorField(null);
      setFormError(t('today.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <StyledSafeAreaView
      testID="habit-details-safe-area"
      edges={['top']}
      className="flex-1 bg-daily-background"
    >
      <FlatList
        className="flex-1 bg-daily-background"
        contentContainerClassName="px-[22px] pt-4 pb-9"
        data={history}
        keyExtractor={({ date }) => date}
        ListHeaderComponent={
          <>
            <View className="mb-5 flex-row items-center justify-between">
              <Pressable
                testID="habit-details-back"
                accessibilityRole="button"
                accessibilityLabel={t('details.backLabel')}
                hitSlop={8}
                onPress={goBack}
                style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
                className="h-12 w-12 items-center justify-center self-start rounded-full border border-daily-border bg-daily-surface shadow-sm"
              >
                <UiIcon name="chevronLeft" color={backIconColor ?? '#5148E5'} size={22} />
              </Pressable>
              {habit && canEditHabit ? (
                <Pressable
                  testID="habit-details-edit"
                  accessibilityRole="button"
                  accessibilityLabel={t('today.editLabel', { title: habit.title })}
                  hitSlop={8}
                  onPress={openEditor}
                  style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
                  className="min-h-12 flex-row items-center justify-center rounded-full border border-daily-border bg-daily-surface px-4 shadow-sm"
                >
                  <Text className="text-sm font-bold text-daily-accent-dark">{t('today.edit')}</Text>
                </Pressable>
              ) : null}
            </View>

            {!validHabitId || loadState.status === 'not-found' ? (
              <View className="rounded-[22px] border border-daily-border bg-daily-surface p-5">
                <Text className="text-[17px] font-extrabold text-daily-ink">{t('details.notFound')}</Text>
                <Text className="mt-2 text-sm text-daily-muted">{t('details.notFoundBody')}</Text>
              </View>
            ) : loadState.status === 'loading' ? (
              <ActivityIndicator accessibilityLabel={t('details.loading')} color={accentColor ?? '#6C63FF'} />
            ) : loadState.status === 'failed' ? (
              <View
                accessibilityRole="alert"
                className="rounded-[22px] border border-daily-border bg-daily-surface p-5"
              >
                <Text className="text-[17px] font-extrabold text-daily-ink">{t('details.unavailable')}</Text>
                <Text className="mt-2 text-sm text-daily-muted">{t('details.loadError')}</Text>
                <Pressable
                  accessibilityRole="button"
                  className="mt-4 min-h-11 items-center justify-center self-start rounded-xl bg-daily-accent px-4"
                  onPress={() => {
                    setLoadState({ status: 'loading' });
                    setRetryAttempt((attempt) => attempt + 1);
                  }}
                >
                  <Text className="font-bold text-white">{t('details.retry')}</Text>
                </Pressable>
              </View>
            ) : loadState.status === 'ready' ? (
              <>
                <View className="mb-5 items-center rounded-[28px] border border-daily-border bg-daily-surface px-6 py-7">
                  <View
                    className="mb-4 h-[76px] w-[76px] items-center justify-center rounded-[26px]"
                    style={{ backgroundColor: `${loadState.habit.colorHex}18` }}
                  >
                    <Text className="text-[40px]">{loadState.habit.emoji}</Text>
                  </View>
                  <Text
                    accessibilityRole="header"
                    className="text-center text-[28px] font-extrabold text-daily-ink-strong"
                  >
                    {loadState.habit.title}
                  </Text>
                  <Text className="mt-2 text-center text-sm capitalize text-daily-muted">
                    {formatScheduledDays(
                      getScheduledDaysOn(loadState.habit.schedulePeriods, scheduleDate),
                      language,
                      {
                        everyDay: t('editor.everyDay'),
                        weekdays: t('editor.weekdays'),
                        weekends: t('editor.weekends'),
                      },
                    )}
                    {' · '}
                    {loadState.habit.timesOfDay.length === 0
                      ? t('editor.anytime')
                      : loadState.habit.timesOfDay.map((time) => t(`editor.${time}`)).join(', ')}
                  </Text>
                  {loadState.habit.reminderTime !== null && (
                    <Text
                      testID="habit-detail-reminder"
                      className="mt-2 text-center text-sm text-daily-accent-dark"
                    >
                      {t('details.reminderAt', {
                        time: formatReminderTime(loadState.habit.reminderTime),
                      })}
                    </Text>
                  )}
                  {!!loadState.habit.description && (
                    <Text className="mt-4 text-center text-[15px] leading-6 text-daily-body">
                      {loadState.habit.description}
                    </Text>
                  )}
                </View>

                <View className="mb-5 flex-row gap-3">
                  <View className="min-h-[104px] flex-1 justify-center rounded-[22px] bg-daily-stat-card p-5">
                    <View className="flex-row items-baseline gap-1">
                      <Text
                        testID="habit-detail-current-streak"
                        className="text-[30px] font-extrabold text-white"
                      >
                        {new Intl.NumberFormat(language).format(streaks?.current ?? 0)}
                      </Text>
                    </View>
                    <Text className="mt-1 text-xs font-bold tracking-[1px] text-daily-stat-label">
                      {t('details.currentStreak')}
                    </Text>
                  </View>
                  <View className="min-h-[104px] flex-1 justify-center rounded-[22px] bg-daily-stat-card p-5">
                    <View className="flex-row items-baseline gap-1">
                      <Text
                        testID="habit-detail-best-streak"
                        className="text-[30px] font-extrabold text-white"
                      >
                        {new Intl.NumberFormat(language).format(streaks?.best ?? 0)}
                      </Text>
                    </View>
                    <Text className="mt-1 text-xs font-bold tracking-[1px] text-daily-stat-label">
                      {t('details.bestStreak')}
                    </Text>
                  </View>
                </View>

                <View className="rounded-t-[22px] border border-daily-border bg-daily-surface p-5">
                  <Text accessibilityRole="header" className="text-[17px] font-extrabold text-daily-ink">
                    {t('details.history')}
                  </Text>
                </View>
              </>
            ) : null}
          </>
        }
        ListEmptyComponent={
          loadState.status === 'ready' ? (
            <View className="rounded-b-[22px] border-x border-b border-daily-border bg-daily-surface px-5 pb-5">
              <Text className="text-sm text-daily-muted">{t('details.noCompletions')}</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: { date } }) => (
          <View
            testID={`completion-${date}`}
            className="flex-row items-center justify-between border-x border-daily-border bg-daily-surface px-5 pt-3"
          >
            <Text className="flex-1 border-t border-daily-divider py-3 text-sm font-semibold text-daily-body">
              {formatDateOnly(
                date,
                { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
                language,
              )}
            </Text>
            <Text
              accessibilityLabel={t('details.completed')}
              className="border-t border-daily-divider py-3 text-sm font-bold text-daily-accent-dark"
            >
              ✓
            </Text>
          </View>
        )}
        ListFooterComponent={
          loadState.status === 'ready' && history.length > 0 ? (
            <View className="h-5 rounded-b-[22px] border-x border-b border-daily-border bg-daily-surface" />
          ) : undefined
        }
      />
      <HabitEditorDialog
        visible={editorVisible}
        mode="edit"
        draft={draft}
        error={formError}
        errorField={formErrorField}
        saving={saving}
        onDraftChange={setDraft}
        onClose={closeEditor}
        onSave={() => void saveEditedHabit()}
      />
    </StyledSafeAreaView>
  );
}
