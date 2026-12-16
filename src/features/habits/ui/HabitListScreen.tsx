import { useCallback, useEffect, useState } from 'react';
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
  getScheduledDaysOn,
  isHabitCompletedOn,
  isScheduledOn,
  validateHabitDraft,
} from '../domain/rules';
import { compareDateOnly } from '../domain/date';
import type { DateOnly, Habit, HabitDraft, HabitFilter } from '../domain/types';
import { deleteHabit, saveHabit, toggleHabitCompletion } from '../application/useCases';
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
  timeOfDay: 'anytime',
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
  const [completions, setCompletions] = useState<{ habitId: number; date: DateOnly; completedAt: number }[]>(
    [],
  );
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
      const records = await Promise.all(
        activeHabits.map((habit) => activeRepository.listCompletions(habit.id)),
      );
      if (isActive()) {
        setHabits(activeHabits);
        setCompletions(records.flat());
        setScreenError('');
      }
    },
    [setCompletions, setHabits, setScreenError],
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
      timeOfDay: habit.timeOfDay,
      scheduledDays: getScheduledDaysOn(habit.schedulePeriods, selectedDate),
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
          timeOfDay: editingHabit.timeOfDay,
          scheduledDays: getScheduledDaysOn(editingHabit.schedulePeriods, selectedDate),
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

  const toggle = async (habit: Habit) => {
    if (!repository) {
      return;
    }
    try {
      const changed = await toggleHabitCompletion(repository, habit, selectedDate, today, currentTimestamp());
      if (changed) {
        await refresh(repository);
        await syncHabitReminders(repository);
      }
    } catch {
      setScreenError(t('today.progressError'));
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
              return (
                <View className="min-h-[82px] flex-row items-center gap-[13px] rounded-[22px] border border-daily-border bg-daily-surface px-[14px] py-[13px]">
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
                      {formatScheduledDays(getScheduledDaysOn(item.schedulePeriods, selectedDate), language, {
                        everyDay: t('editor.everyDay'),
                        weekdays: t('editor.weekdays'),
                        weekends: t('editor.weekends'),
                      })}
                      {' · '}
                      {t(`editor.${item.timeOfDay}`)}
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
                  <Pressable
                    testID={`habit-completion-${item.id}`}
                    accessibilityRole="checkbox"
                    accessibilityLabel={t(completed ? 'today.markComplete' : 'today.complete', {
                      title: item.title,
                    })}
                    accessibilityState={{ checked: completed, disabled: !canCompleteSelectedDate }}
                    disabled={!canCompleteSelectedDate}
                    onPress={() => void toggle(item)}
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
