import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCSSVariable } from 'uniwind';
import { useTranslation } from 'react-i18next';

import { calculateStreaks, getScheduledDaysOn } from '../domain/rules';
import { addDays, compareDateOnly } from '../domain/date';
import type { Habit, HabitCompletion } from '../domain/types';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import { useToday } from '@/src/shared/hooks/useToday';
import { formatDateOnly } from './DateSelectorStrip';
import { formatScheduledDays } from './formatScheduledDays';

export default function HabitDetailsScreen() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { habitId: rawHabitId } = useLocalSearchParams<{ habitId: string }>();
  const database = useSQLiteContext();
  const today = useToday();
  const accentColor = useCSSVariable('--color-daily-accent');
  const habitId = Number(rawHabitId);
  const validHabitId = Number.isSafeInteger(habitId) && habitId > 0;
  const [loadState, setLoadState] = useState<
    | { readonly status: 'loading' }
    | { readonly status: 'failed' }
    | { readonly status: 'not-found' }
    | { readonly status: 'ready'; readonly habit: Habit; readonly completions: readonly HabitCompletion[] }
  >({ status: 'loading' });
  const [retryAttempt, setRetryAttempt] = useState(0);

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

  return (
    <FlatList
      className="flex-1 bg-daily-background"
      contentContainerClassName="px-[22px] pt-5 pb-9"
      data={history}
      keyExtractor={({ date }) => date}
      ListHeaderComponent={
        <>
          <Pressable
            testID="habit-details-back"
            accessibilityRole="button"
            accessibilityLabel={t('details.backLabel')}
            onPress={goBack}
            className="mb-6 min-h-11 flex-row items-center self-start pr-4"
          >
            <Text className="text-[15px] font-bold text-daily-accent-dark">{t('details.back')}</Text>
          </Pressable>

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
                  {t(`editor.${loadState.habit.timeOfDay}`)}
                </Text>
                {!!loadState.habit.description && (
                  <Text className="mt-4 text-center text-[15px] leading-6 text-daily-body">
                    {loadState.habit.description}
                  </Text>
                )}
              </View>

              <View className="mb-5 flex-row gap-3">
                <View className="min-h-[104px] flex-1 justify-center rounded-[22px] bg-daily-ink p-5">
                  <View className="flex-row items-baseline gap-1">
                    <Text
                      testID="habit-detail-current-streak"
                      className="text-[30px] font-extrabold text-white"
                    >
                      {new Intl.NumberFormat(language).format(streaks?.current ?? 0)}
                    </Text>
                    <Text className="text-xs font-semibold text-daily-surface-muted">
                      {t('details.streakUnit', { count: streaks?.current ?? 0 })}
                    </Text>
                  </View>
                  <Text className="mt-1 text-[10px] font-bold tracking-[1px] text-daily-surface-muted">
                    {t('details.currentStreak')}
                  </Text>
                </View>
                <View className="min-h-[104px] flex-1 justify-center rounded-[22px] bg-daily-ink p-5">
                  <View className="flex-row items-baseline gap-1">
                    <Text testID="habit-detail-best-streak" className="text-[30px] font-extrabold text-white">
                      {new Intl.NumberFormat(language).format(streaks?.best ?? 0)}
                    </Text>
                    <Text className="text-xs font-semibold text-daily-surface-muted">
                      {t('details.streakUnit', { count: streaks?.best ?? 0 })}
                    </Text>
                  </View>
                  <Text className="mt-1 text-[10px] font-bold tracking-[1px] text-daily-surface-muted">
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
  );
}
