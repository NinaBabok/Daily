import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCSSVariable, withUniwind } from 'uniwind';
import { useTranslation } from 'react-i18next';

import {
  filterHabits,
  getDailyTarget,
  getScheduledDaysOn,
  isHabitCompletedOn,
  isScheduledOn,
  validateHabitDraft,
} from '../domain/rules';
import { compareDateOnly } from '../domain/date';
import type { DateOnly, Habit, HabitDraft, HabitFilter, HabitProgress } from '../domain/types';
import { adjustHabitProgress, deleteHabit, saveHabit, toggleHabitCompletion } from '../application/useCases';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import { reconcileHabitReminders } from '@/src/features/reminders/application/reconcileHabitReminders';
import { androidReminderScheduler } from '@/src/features/reminders/data/AndroidReminderScheduler';
import { formatReminderTime } from '@/src/features/reminders/domain/reminderPreferences';
import { useToday } from '@/src/shared/hooks/useToday';
import { detectAppLanguage } from '@/src/shared/i18n/languages';
import { currentTimestamp } from '@/src/shared/time/systemClock';
import { HabitEditorDialog } from './HabitEditorDialog';
import { DateSelectorStrip, formatDateOnly } from './DateSelectorStrip';
import { formatScheduledDays } from './formatScheduledDays';
import { localizeHabitError } from './localizeHabitError';

const initialDraft: HabitDraft = {
  title: '',
  description: '',
  emoji: '✨',
  colorHex: '#6C63FF',
  timesOfDay: [],
  scheduledDays: [0, 1, 2, 3, 4, 5, 6],
  reminderTime: null,
};

const actionMenuWidth = 176;
const actionMenuHeight = 104;

const StyledSafeAreaView = withUniwind(SafeAreaView);

const filters: readonly { label: string; value: HabitFilter }[] = [
  { label: 'today.filterAll', value: 'all' },
  { label: 'today.filterMorning', value: 'morning' },
  { label: 'today.filterAfternoon', value: 'afternoon' },
  { label: 'today.filterEvening', value: 'evening' },
];

export default function HabitListScreen() {
  const { t, i18n } = useTranslation();
  const language = detectAppLanguage(i18n.resolvedLanguage ?? i18n.language);
  const { todayReminder } = useLocalSearchParams<{ todayReminder?: string }>();
  const isFocused = useIsFocused();
  const database = useSQLiteContext();
  const today = useToday();
  const windowSize = useWindowDimensions();
  const accentColor = useCSSVariable('--color-daily-accent');
  const [repository, setRepository] = useState<SQLiteHabitRepository | null>(null);
  const [habits, setHabits] = useState<readonly Habit[]>([]);
  const [progress, setProgress] = useState<HabitProgress[]>([]);
  const [loggingProgress, setLoggingProgress] = useState(false);
  const progressWrite = useRef(false);
  const completions = progress.filter(({ quantity, target }) => quantity >= target);
  const [filter, setFilter] = useState<HabitFilter>('all');
  const [draft, setDraft] = useState<HabitDraft>(initialDraft);
  const [formError, setFormError] = useState('');
  const [formErrorField, setFormErrorField] = useState<keyof HabitDraft | null>(null);
  const [screenError, setScreenError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [selectedDateOverride, setSelectedDateOverride] = useState<DateOnly | null>(null);
  const [lastTodayReminder, setLastTodayReminder] = useState(todayReminder);
  if (lastTodayReminder !== todayReminder) {
    setLastTodayReminder(todayReminder);
    if (todayReminder !== undefined) {
      setSelectedDateOverride(null);
      setFilter('all');
    }
  }
  const [openMenu, setOpenMenu] = useState<{
    habit: Habit;
    left: number;
    top: number;
  } | null>(null);

  const refresh = useCallback(
    async (activeRepository: SQLiteHabitRepository, isActive: () => boolean = () => true) => {
      const activeHabits = await activeRepository.listAll();
      const records = await Promise.all(activeHabits.map((habit) => activeRepository.listProgress(habit.id)));
      if (isActive()) {
        setHabits(activeHabits);
        setProgress(records.flat());
        setScreenError('');
      }
    },
    [setProgress, setHabits, setScreenError],
  );

  const syncHabitReminders = async (activeRepository: SQLiteHabitRepository) => {
    if (Platform.OS !== 'android') {
      return;
    }
    try {
      await reconcileHabitReminders(activeRepository, androidReminderScheduler, language, new Date());
    } catch {
      setScreenError(t('today.reminderSyncError'));
    }
  };

  useEffect(() => {
    if (!isFocused) {
      return;
    }

    let active = true;
    const loadHabits = async () => {
      try {
        const activeRepository = await SQLiteHabitRepository.create(database);
        await refresh(activeRepository, () => active);
        if (active) {
          setRepository(activeRepository);
          setLoadFailed(false);
        }
      } catch {
        if (active) {
          setLoadFailed(true);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void loadHabits();
    return () => {
      active = false;
    };
  }, [database, isFocused, refresh, retryAttempt]);

  const startCreatingHabit = () => {
    setDraft(initialDraft);
    setEditingHabit(null);
    setFormError('');
    setFormErrorField(null);
    setIsAdding(true);
  };

  const selectedDate = selectedDateOverride ?? today;
  const numberFormat = new Intl.NumberFormat(language);
  const getEditTarget = (habit: Habit) =>
    getDailyTarget(habit, compareDateOnly(habit.startsOn, today) > 0 ? habit.startsOn : today);
  const scheduledHabits = habits.filter((habit) =>
    isScheduledOn(habit.schedulePeriods, selectedDate, habit.startsOn, habit.inactiveFrom),
  );
  const visibleHabits = filterHabits(scheduledHabits, filter);

  const hasHabitsOnSelectedDate = scheduledHabits.length > 0;
  const isEmptyFilter = filter !== 'all' && hasHabitsOnSelectedDate;
  const canCompleteSelectedDate = compareDateOnly(selectedDate, today) <= 0;
  const selectedDateLabel =
    selectedDate === today
      ? t('navigation.today')
      : formatDateOnly(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' }, language);
  const getCalendarDayStatus = (date: DateOnly): 'pending' | 'complete' | null => {
    const scheduledHabits = habits.filter((habit) =>
      isScheduledOn(habit.schedulePeriods, date, habit.startsOn, habit.inactiveFrom),
    );
    if (scheduledHabits.length === 0) {
      return null;
    }
    return scheduledHabits.every((habit) => isHabitCompletedOn(completions, habit.id, date))
      ? 'complete'
      : 'pending';
  };

  const addHabit = async () => {
    if (!repository) {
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
          reminderPermissionGranted = await androidReminderScheduler.requestPermission(language);
        } catch {
          reminderPermissionGranted = false;
        }
        if (!reminderPermissionGranted) {
          draftToSave = { ...draft, reminderTime: null };
        }
      }
      const result = await saveHabit(
        repository,
        draftToSave,
        currentTimestamp(),
        selectedDate,
        editingHabit?.id,
        editingHabit ? today : undefined,
      );
      if (!result.ok) {
        const firstError = Object.entries(result.errors)[0] as [keyof HabitDraft, string] | undefined;
        setFormErrorField(firstError?.[0] ?? null);
        setFormError(localizeHabitError(firstError?.[1] ?? t('today.saveValidation'), t, language));
        return;
      }
      await refresh(repository);
      await syncHabitReminders(repository);
      if (!reminderPermissionGranted) {
        Alert.alert(t('editor.reminderPermissionTitle'), t('editor.reminderPermissionDenied'));
      }
      setDraft(initialDraft);
      setFormErrorField(null);
      setIsAdding(false);
      setEditingHabit(null);
    } catch {
      setFormErrorField(null);
      setFormError(t('today.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const startEditing = (habit: Habit) => {
    setDraft({
      title: habit.title,
      description: habit.description,
      emoji: habit.emoji,
      colorHex: habit.colorHex,
      timesOfDay: habit.timesOfDay,
      scheduledDays: getScheduledDaysOn(habit.schedulePeriods, selectedDate),
      dailyTarget: getEditTarget(habit),
      reminderTime: habit.reminderTime,
    });
    setEditingHabit(habit);
    setFormError('');
    setFormErrorField(null);
  };

  const editMenuHabit = () => {
    if (!openMenu) {
      return;
    }
    const { habit } = openMenu;
    setOpenMenu(null);
    startEditing(habit);
  };

  const deleteMenuHabit = () => {
    if (!openMenu) {
      return;
    }
    const { habit } = openMenu;
    setOpenMenu(null);
    confirmDelete(habit);
  };

  const closeEditor = () => {
    if (saving) {
      return;
    }
    const baseline = editingHabit
      ? {
          title: editingHabit.title,
          description: editingHabit.description,
          emoji: editingHabit.emoji,
          colorHex: editingHabit.colorHex,
          timesOfDay: editingHabit.timesOfDay,
          scheduledDays: getScheduledDaysOn(editingHabit.schedulePeriods, selectedDate),
          dailyTarget: getEditTarget(editingHabit),
          reminderTime: editingHabit.reminderTime,
        }
      : initialDraft;
    const hasChanges = Object.keys(baseline).some(
      (key) => draft[key as keyof HabitDraft] !== baseline[key as keyof HabitDraft],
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

  const discardEditor = () => {
    setIsAdding(false);
    setEditingHabit(null);
    setDraft(initialDraft);
    setFormError('');
    setFormErrorField(null);
  };

  const confirmDelete = (habit: Habit) => {
    Alert.alert(
      t('today.deleteTitle'),
      t('today.deleteMessage', {
        title: habit.title,
      }),
      [
        { text: t('today.cancel'), style: 'cancel' },
        {
          text: t('today.delete'),
          style: 'destructive',
          onPress: () => {
            if (!repository) {
              return;
            }
            void deleteHabit(repository, habit.id)
              .then(async () => {
                await refresh(repository);
                await syncHabitReminders(repository);
              })
              .catch(() => setScreenError(t('today.deleteError')));
          },
        },
      ],
    );
  };

  const logProgress = async (habit: Habit, delta?: -1 | 1) => {
    if (!repository || progressWrite.current) {
      return;
    }
    progressWrite.current = true;
    setLoggingProgress(true);
    try {
      const now = currentTimestamp();
      const changed =
        delta === undefined
          ? await toggleHabitCompletion(repository, habit, selectedDate, today, now)
          : await adjustHabitProgress(repository, habit, selectedDate, today, delta, now);
      if (changed) {
        await refresh(repository);
        void syncHabitReminders(repository);
      }
    } catch {
      setScreenError(t('today.progressError'));
    } finally {
      progressWrite.current = false;
      setLoggingProgress(false);
    }
  };

  return (
    <StyledSafeAreaView className="flex-1 bg-daily-background">
      <View className="flex-1 px-[22px] pt-4">
        <View className="mb-[22px] flex-row items-center justify-between">
          <View className="min-w-0 flex-1 pr-3">
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              className="text-[34px] font-extrabold tracking-[-1px] text-daily-ink-strong"
            >
              {selectedDateLabel}
            </Text>
          </View>
          <Pressable
            testID="add-habit-button"
            accessibilityRole="button"
            accessibilityLabel={t('today.createHabit')}
            accessibilityState={{ disabled: loading || loadFailed }}
            disabled={loading || loadFailed}
            onPress={startCreatingHabit}
            className="h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-daily-accent"
          >
            <Text className="text-[29px] leading-8 text-white">＋</Text>
          </Pressable>
        </View>

        <DateSelectorStrip
          key={todayReminder}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDateOverride}
          getDayStatus={getCalendarDayStatus}
        />
        {selectedDate !== today && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelectedDateOverride(null)}
            className="mb-3 mt-[-12px] self-start py-1.5"
          >
            <Text className="text-xs font-bold text-daily-accent-dark">{t('today.backToToday')}</Text>
          </Pressable>
        )}

        {!!screenError && (
          <Text
            accessibilityRole="alert"
            className="mb-3 rounded-xl bg-daily-danger-surface p-3 text-[13px] text-daily-danger"
          >
            {screenError}
          </Text>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mb-[18px] h-12 flex-grow-0"
          contentContainerClassName="items-center gap-2"
        >
          {filters.map((item) => (
            <Pressable
              key={item.value}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === item.value }}
              onPress={() => setFilter(item.value)}
              className={`h-12 items-center justify-center rounded-full border px-4 ${filter === item.value ? 'border-daily-accent-soft bg-daily-accent-soft' : 'border-transparent bg-daily-surface-muted'}`}
            >
              <Text
                className={`text-xs font-semibold ${filter === item.value ? 'text-daily-accent-dark' : 'text-daily-muted'}`}
              >
                {t(item.label)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {loading ? (
          <View className="flex-1 items-center justify-center gap-3">
            <ActivityIndicator color={accentColor ?? '#6C63FF'} />
            <Text className="mt-2 text-center text-sm text-daily-muted">{t('today.loading')}</Text>
          </View>
        ) : loadFailed ? (
          <View className="my-5 min-h-[220px] flex-1 items-center justify-center rounded-[28px] bg-daily-surface p-7">
            <Text className="mb-4 text-[36px]">⚠️</Text>
            <Text accessibilityRole="alert" className="text-center text-sm text-daily-muted">
              {t('today.loadError')}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setLoading(true);
                setLoadFailed(false);
                setScreenError('');
                setRetryAttempt((attempt) => attempt + 1);
              }}
              className="mt-5 min-h-11 items-center justify-center rounded-full bg-daily-accent px-5"
            >
              <Text className="text-sm font-bold text-white">{t('today.retry')}</Text>
            </Pressable>
          </View>
        ) : visibleHabits.length === 0 ? (
          <View className="my-5 min-h-[280px] flex-1 items-center justify-center rounded-[28px] bg-daily-surface p-7">
            <Text className="mb-[18px] text-[44px]">🌱</Text>
            <Text className="text-center text-xl font-extrabold text-daily-ink">
              {isEmptyFilter
                ? t('today.emptyFilteredTitle')
                : t(selectedDate === today ? 'today.emptyTodayTitle' : 'today.emptyDateTitle')}
            </Text>
            <Text className="mt-2 text-center text-sm text-daily-muted">
              {isEmptyFilter ? t('today.emptyFilteredBody') : t('today.emptyBody')}
            </Text>
            {isEmptyFilter ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setFilter('all')}
                className="mt-5 min-h-11 items-center justify-center rounded-full bg-daily-accent-soft px-5"
              >
                <Text className="text-sm font-bold text-daily-accent-dark">{t('today.showAllHabits')}</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={startCreatingHabit}
                className="mt-5 min-h-[50px] items-center justify-center rounded-2xl bg-daily-accent px-5"
              >
                <Text className="text-[15px] font-bold text-white">{t('today.createHabit')}</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <FlatList
            data={visibleHabits}
            keyExtractor={(habit) => String(habit.id)}
            contentContainerClassName="gap-3 pb-[30px]"
            renderItem={({ item }) => {
              const completed = isHabitCompletedOn(completions, item.id, selectedDate);
              const target = getDailyTarget(item, selectedDate);
              const quantity =
                progress.find(({ habitId, date }) => habitId === item.id && date === selectedDate)
                  ?.quantity ?? 0;
              const readOnly = !canCompleteSelectedDate || loggingProgress;
              return (
                <View className="min-h-[82px] justify-center rounded-[22px] border border-daily-border bg-daily-surface px-[14px] py-[13px]">
                  <View className="flex-row items-center gap-[13px]">
                    <View
                      className="h-[50px] w-[50px] items-center justify-center rounded-[17px]"
                      style={{ backgroundColor: `${item.colorHex}18` }}
                    >
                      <Text className="text-[25px]">{item.emoji}</Text>
                    </View>
                    <Pressable
                      testID={`habit-details-${item.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('today.viewDetails', { title: item.title })}
                      onPress={() =>
                        router.push({ pathname: '/habits/[habitId]', params: { habitId: String(item.id) } })
                      }
                      className="flex-1"
                    >
                      <Text
                        testID={`habit-title-${item.id}`}
                        className={`text-base font-bold ${completed ? 'text-daily-completed line-through' : 'text-daily-ink'}`}
                      >
                        {item.title}
                      </Text>
                      <Text className="mt-[5px] text-xs capitalize text-daily-muted">
                        {formatScheduledDays(
                          getScheduledDaysOn(item.schedulePeriods, selectedDate),
                          language,
                          {
                            everyDay: t('editor.everyDay'),
                            weekdays: t('editor.weekdays'),
                            weekends: t('editor.weekends'),
                          },
                        )}
                        {' · '}
                        {item.timesOfDay.length === 0
                          ? t('editor.anytime')
                          : item.timesOfDay.map((time) => t(`editor.${time}`)).join(', ')}
                        {item.reminderTime !== null && (
                          <>
                            {' · '}
                            <Text testID={`habit-reminder-time-${item.id}`}>
                              {formatReminderTime(item.reminderTime)}
                            </Text>
                          </>
                        )}
                      </Text>
                    </Pressable>
                    {target === 1 && (
                      <Pressable
                        testID={`habit-completion-${item.id}`}
                        accessibilityRole="checkbox"
                        accessibilityLabel={t(completed ? 'today.markComplete' : 'today.complete', {
                          title: item.title,
                        })}
                        accessibilityState={{ checked: completed, disabled: readOnly }}
                        disabled={readOnly}
                        onPress={() => void logProgress(item)}
                        className={`h-12 w-12 items-center justify-center rounded-xl ${canCompleteSelectedDate ? '' : 'opacity-40'}`}
                      >
                        <View
                          className={`h-[27px] w-[27px] items-center justify-center rounded-[9px] border-[1.5px] ${completed ? 'border-daily-accent bg-daily-accent' : 'border-daily-check-border'}`}
                        >
                          <Text
                            className={`text-base font-extrabold ${completed ? 'text-white' : 'text-transparent'}`}
                          >
                            {completed ? '✓' : ''}
                          </Text>
                        </View>
                      </Pressable>
                    )}
                    <Pressable
                      testID={`habit-menu-${item.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('today.moreOptions', { title: item.title })}
                      accessibilityState={{ expanded: openMenu?.habit.id === item.id }}
                      onPress={(event) => {
                        const { pageX, pageY } = event.nativeEvent;
                        setOpenMenu({
                          habit: item,
                          left: Math.max(
                            12,
                            Math.min(pageX - actionMenuWidth + 20, windowSize.width - actionMenuWidth - 12),
                          ),
                          top: Math.max(12, Math.min(pageY - 18, windowSize.height - actionMenuHeight - 12)),
                        });
                      }}
                      className="h-12 w-12 items-center justify-center rounded-xl"
                    >
                      <Text className="text-[25px] leading-7 text-daily-muted">⋮</Text>
                    </Pressable>
                  </View>
                  {target > 1 && (
                    <View className="mt-2 flex-row items-center justify-end gap-2">
                      <Text
                        accessibilityLabel={t('today.countedProgress', {
                          quantity: numberFormat.format(quantity),
                          target: numberFormat.format(target),
                        })}
                        className="mr-2 flex-1 text-sm font-semibold text-daily-body"
                      >
                        {completed ? '✓ ' : ''}
                        {numberFormat.format(quantity)} / {numberFormat.format(target)}
                      </Text>
                      {([-1, 1] as const).map((delta) => {
                        const disabled = readOnly || (delta === -1 ? quantity === 0 : quantity >= target);
                        return (
                          <Pressable
                            key={delta}
                            accessibilityRole="button"
                            accessibilityLabel={t(
                              delta === -1 ? 'today.removeProgress' : 'today.addProgress',
                              { title: item.title },
                            )}
                            accessibilityState={{ disabled }}
                            disabled={disabled}
                            onPress={() => void logProgress(item, delta)}
                            className={`h-12 min-w-12 items-center justify-center rounded-xl bg-daily-accent-soft ${disabled ? 'opacity-50' : ''}`}
                          >
                            <Text className="text-xl font-bold text-daily-accent-dark">
                              {delta === -1 ? '−' : '+'}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            }}
          />
        )}
      </View>

      <Modal
        animationType="fade"
        onRequestClose={() => setOpenMenu(null)}
        statusBarTranslucent
        transparent
        visible={openMenu !== null}
      >
        {openMenu && (
          <View className="flex-1" accessibilityViewIsModal>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('today.closeMenu')}
              onPress={() => setOpenMenu(null)}
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundColor: 'rgba(0, 0, 0, 0.12)',
              }}
            />
            <View
              className="overflow-hidden rounded-2xl border border-daily-border bg-daily-surface"
              style={{ position: 'absolute', left: openMenu.left, top: openMenu.top, width: actionMenuWidth }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('today.editLabel', { title: openMenu.habit.title })}
                onPress={editMenuHabit}
                className="min-h-12 justify-center px-4"
              >
                <Text className="text-sm font-semibold text-daily-ink">{t('today.edit')}</Text>
              </Pressable>
              <View className="h-px bg-daily-divider" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('today.deleteLabel', { title: openMenu.habit.title })}
                onPress={deleteMenuHabit}
                className="min-h-12 justify-center px-4"
              >
                <Text className="text-sm font-semibold text-daily-danger">{t('today.delete')}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </Modal>

      <HabitEditorDialog
        visible={isAdding || editingHabit !== null}
        mode={editingHabit ? 'edit' : 'create'}
        draft={draft}
        error={formError}
        errorField={formErrorField}
        saving={saving}
        onDraftChange={setDraft}
        onClose={closeEditor}
        onSave={() => void addHabit()}
      />
    </StyledSafeAreaView>
  );
}
