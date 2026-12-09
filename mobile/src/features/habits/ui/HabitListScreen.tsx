import { useCallback, useEffect, useState } from 'react';
import { Alert, ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCSSVariable, withUniwind } from 'uniwind';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '@/src/shared/ui/UiIcon';

import { filterHabits, isHabitCompletedOn } from '../domain/rules';
import { compareDateOnly } from '../domain/date';
import type { DateOnly, Habit, HabitDraft, HabitFilter } from '../domain/types';
import { deleteHabit, saveHabit, toggleHabitCompletion } from '../application/useCases';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import { useToday } from '@/src/shared/hooks/useToday';
import { currentTimestamp } from '@/src/shared/time/systemClock';
import { HabitEditorDialog } from './HabitEditorDialog';
import { DateSelectorStrip, formatDateOnly } from './DateSelectorStrip';

const initialDraft: HabitDraft = {
  title: '',
  description: '',
  emoji: '✨',
  colorHex: '#6C63FF',
  timeOfDay: 'anytime',
  frequency: 'daily',
};

const StyledSafeAreaView = withUniwind(SafeAreaView);

const filters: readonly { label: string; value: HabitFilter }[] = [
  { label: 'today.filterAll', value: 'all' },
  { label: 'today.filterAnytime', value: 'anytime' },
  { label: 'today.filterMorning', value: 'morning' },
  { label: 'today.filterAfternoon', value: 'afternoon' },
  { label: 'today.filterEvening', value: 'evening' },
];

export default function HabitListScreen() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const database = useSQLiteContext();
  const today = useToday();
  const [accentColor, dangerColor] = useCSSVariable(['--color-daily-accent', '--color-daily-danger']);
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
  const [saving, setSaving] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [selectedDateOverride, setSelectedDateOverride] = useState<DateOnly | null>(null);

  const localizeHabitError = (message: string) => {
    if (message === 'Enter a habit name.') {
      return t('editor.errorName');
    }
    if (message === 'Choose a valid color.') {
      return t('editor.errorColor');
    }
    if (message === 'Choose a valid time of day.') {
      return t('editor.errorTimeOfDay');
    }
    if (message === 'Choose a valid frequency.') {
      return t('editor.errorFrequency');
    }
    const lengthMatch = /^Use (\d+) characters or fewer\.$/.exec(message);
    if (lengthMatch?.[1]) {
      return t('editor.errorLength', {
        count: new Intl.NumberFormat(language).format(Number(lengthMatch[1])),
      });
    }
    return t('today.saveValidation');
  };

  const refresh = useCallback(async (activeRepository: SQLiteHabitRepository) => {
    const activeHabits = await activeRepository.listActive();
    const records = await Promise.all(
      activeHabits.map((habit) => activeRepository.listCompletions(habit.id)),
    );
    setHabits(activeHabits);
    setCompletions(records.flat());
    setScreenError('');
  }, []);

  const loadHabits = useCallback(async () => {
    try {
      const activeRepository = await SQLiteHabitRepository.create(database);
      await refresh(activeRepository);
      setRepository(activeRepository);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [database, refresh]);

  useEffect(() => {
    void Promise.resolve().then(loadHabits);
  }, [loadHabits]);

  const visibleHabits = filterHabits(habits, filter);
  const selectedDate = selectedDateOverride ?? today;
  const completedCount = visibleHabits.filter((habit) =>
    isHabitCompletedOn(completions, habit.id, selectedDate),
  ).length;
  const selectedDateLabel =
    selectedDate === today
      ? t('navigation.today')
      : formatDateOnly(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' }, language);

  const addHabit = async () => {
    if (!repository) {
      return;
    }
    setSaving(true);
    setFormError('');
    setFormErrorField(null);
    try {
      const result = await saveHabit(repository, draft, currentTimestamp(), editingHabit?.id);
      if (!result.ok) {
        const firstError = Object.entries(result.errors)[0] as [keyof HabitDraft, string] | undefined;
        setFormErrorField(firstError?.[0] ?? null);
        setFormError(localizeHabitError(firstError?.[1] ?? t('today.saveValidation')));
        return;
      }
      await refresh(repository);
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
      frequency: habit.frequency,
    });
    setEditingHabit(habit);
    setFormError('');
    setFormErrorField(null);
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
          frequency: editingHabit.frequency,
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
    Alert.alert(t('today.deleteTitle'), t('today.deleteMessage', { title: habit.title }), [
      { text: t('today.cancel'), style: 'cancel' },
      {
        text: t('today.delete'),
        style: 'destructive',
        onPress: () => {
          if (!repository) {
            return;
          }
          void deleteHabit(repository, habit.id)
            .then(() => refresh(repository))
            .catch(() => setScreenError(t('today.deleteError')));
        },
      },
    ]);
  };

  const toggle = async (habit: Habit) => {
    if (!repository) {
      return;
    }
    try {
      const changed = await toggleHabitCompletion(repository, habit, selectedDate, today, currentTimestamp());
      if (changed) {
        await refresh(repository);
      }
    } catch {
      setScreenError(t('today.progressError'));
    }
  };

  return (
    <StyledSafeAreaView className="flex-1 bg-daily-background">
      <View className="flex-1 px-[22px] pt-4">
        <View className="mb-[22px] flex-row items-center justify-between">
          <View>
            <Text className="text-[10px] font-bold tracking-[1.8px] text-daily-subtle">
              {t('today.eyebrow')}
            </Text>
            <Text className="mt-[5px] text-[34px] font-extrabold tracking-[-1px] text-daily-ink-strong">
              {selectedDateLabel}
            </Text>
            {!loading && !loadFailed && (
              <Text className="mt-1 text-sm text-daily-subtle">
                {t('today.completedCount', {
                  count: visibleHabits.length,
                  total: new Intl.NumberFormat(language).format(visibleHabits.length),
                  completed: new Intl.NumberFormat(language).format(completedCount),
                })}
              </Text>
            )}
          </View>
          <Pressable
            testID="add-habit-button"
            accessibilityRole="button"
            accessibilityLabel={t('today.addHabit')}
            accessibilityState={{ disabled: loading || loadFailed }}
            disabled={loading || loadFailed}
            onPress={() => {
              setDraft(initialDraft);
              setEditingHabit(null);
              setFormError('');
              setFormErrorField(null);
              setIsAdding(true);
            }}
            className="h-12 w-12 items-center justify-center rounded-2xl bg-daily-accent"
          >
            <Text className="text-[29px] leading-8 text-white">＋</Text>
          </Pressable>
        </View>

        <DateSelectorStrip today={today} selectedDate={selectedDate} onSelectDate={setSelectedDateOverride} />
        {compareDateOnly(selectedDate, today) < 0 && (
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
          className="mb-[18px] h-10 flex-grow-0"
          contentContainerClassName="items-center gap-2"
        >
          {filters.map((item) => (
            <Pressable
              key={item.value}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === item.value }}
              onPress={() => setFilter(item.value)}
              className={`h-9 items-center justify-center rounded-full border px-4 ${filter === item.value ? 'border-daily-accent-soft bg-daily-accent-soft' : 'border-transparent bg-daily-surface-muted'}`}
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
                void loadHabits();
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
              {habits.length === 0 ? t('today.emptyTitle') : t('today.emptyFilteredTitle')}
            </Text>
            <Text className="mt-2 text-center text-sm text-daily-muted">
              {habits.length === 0 ? t('today.emptyBody') : t('today.emptyFilteredBody')}
            </Text>
            {habits.length > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setFilter('all')}
                className="mt-5 min-h-11 items-center justify-center rounded-full bg-daily-accent-soft px-5"
              >
                <Text className="text-sm font-bold text-daily-accent-dark">{t('today.showAllHabits')}</Text>
              </Pressable>
            )}
            {habits.length === 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsAdding(true)}
                className="mt-5 min-h-[50px] items-center justify-center rounded-2xl bg-daily-accent px-5"
              >
                <Text className="text-[15px] font-bold text-white">{t('today.createFirst')}</Text>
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
                      {t(`editor.${item.frequency}`)} · {t(`editor.${item.timeOfDay}`)}
                    </Text>
                  </Pressable>
                  <Pressable
                    testID={`habit-edit-${item.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('today.editLabel', { title: item.title })}
                    onPress={() => startEditing(item)}
                    className="h-10 w-10 items-center justify-center rounded-full"
                  >
                    <UiIcon name="edit" color={accentColor ?? '#6C63FF'} size={18} />
                  </Pressable>
                  <Pressable
                    testID={`habit-delete-${item.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('today.deleteLabel', { title: item.title })}
                    onPress={() => confirmDelete(item)}
                    className="h-10 w-10 items-center justify-center rounded-full"
                  >
                    <UiIcon name="delete" color={dangerColor ?? '#B42318'} size={18} />
                  </Pressable>
                  <Pressable
                    testID={`habit-completion-${item.id}`}
                    accessibilityRole="checkbox"
                    accessibilityLabel={t(completed ? 'today.markComplete' : 'today.complete', {
                      title: item.title,
                    })}
                    accessibilityState={{ checked: completed }}
                    onPress={() => void toggle(item)}
                    className="h-11 w-11 items-center justify-center rounded-xl"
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
                </View>
              );
            }}
          />
        )}
      </View>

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
