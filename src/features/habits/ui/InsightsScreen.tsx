import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCSSVariable, withUniwind } from 'uniwind';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { addDays } from '../domain/date';
import { calculateAllHabitsStreaks, calculateStreaks, isScheduledOn } from '../domain/rules';
import type { DateOnly, Habit } from '../domain/types';
import { SQLiteHabitRepository } from '../data/SQLiteHabitRepository';
import { useToday } from '@/src/shared/hooks/useToday';
import { formatDateOnly } from './DateSelectorStrip';

interface HabitProgress {
  habit: Habit;
  dates: readonly DateOnly[];
}

const StyledSafeAreaView = withUniwind(SafeAreaView);

function StreakRecord({
  testID,
  label,
  value,
  habitName,
}: Readonly<{ testID: string; label: string; value: string; habitName?: string }>) {
  return (
    <View
      testID={testID}
      className="flex-row items-center gap-4 rounded-2xl border border-daily-border bg-daily-accent-soft px-4 py-3"
    >
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold text-daily-ink">{label}</Text>
        {!!habitName && (
          <Text testID={`${testID}-name`} className="mt-0.5 text-sm text-daily-muted">
            {habitName}
          </Text>
        )}
      </View>
      <Text
        testID={`${testID}-value`}
        className="max-w-[45%] shrink-0 text-right text-xl font-extrabold text-daily-accent-dark"
      >
        {value}
      </Text>
    </View>
  );
}

export default function InsightsScreen() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const database = useSQLiteContext();
  const today = useToday();
  const accentColor = useCSSVariable('--color-daily-accent');
  const [progress, setProgress] = useState<readonly HabitProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const loadProgress = useCallback(
    async (isActive: () => boolean) => {
      try {
        const repository = await SQLiteHabitRepository.create(database);
        const habits = await repository.listAll();
        const records = await Promise.all(
          habits.map(async (habit) => ({
            habit,
            dates: (await repository.listCompletions(habit.id)).map(({ date }) => date),
          })),
        );
        if (isActive()) {
          setProgress(records);
        }
      } catch {
        if (isActive()) {
          setFailed(true);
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
      void Promise.resolve().then(() => {
        if (!active) {
          return;
        }
        setLoading(true);
        setFailed(false);
        return loadProgress(() => active);
      });
      return () => {
        active = false;
      };
    }, [loadProgress]),
  );

  const streaks = progress.map(({ habit, dates }) =>
    calculateStreaks(habit.schedulePeriods, dates, today, today, habit.startsOn, habit.inactiveFrom),
  );
  const completionDatesByHabit = new Map<number, readonly DateOnly[]>();
  for (const { habit, dates } of progress) {
    completionDatesByHabit.set(habit.id, dates);
  }
  const { best: bestAllHabitsStreak } = calculateAllHabitsStreaks(
    progress.map(({ habit }) => habit),
    completionDatesByHabit,
    today,
  );
  const bestSingleHabit = progress.reduce<{ readonly habit: Habit; readonly streak: number } | null>(
    (best, { habit }, index) => {
      const streak = streaks[index]?.best ?? 0;
      return !best || streak > best.streak ? { habit, streak } : best;
    },
    null,
  );
  const formatDays = (count: number) =>
    t('insights.days', {
      count,
      formattedCount: new Intl.NumberFormat(language).format(count),
    });
  const week = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6));
  const weekProgress = week.map((date) => {
    const scheduled = progress.filter(({ habit }) =>
      isScheduledOn(habit.schedulePeriods, date, habit.startsOn, habit.inactiveFrom),
    );
    const completed = scheduled.filter(({ dates }) => dates.includes(date)).length;
    return { date, scheduled: scheduled.length, completed };
  });

  return (
    <StyledSafeAreaView edges={['top']} className="flex-1 bg-daily-background">
      <ScrollView className="flex-1" contentContainerClassName="px-[22px] pt-4 pb-9">
        <Text className="text-[32px] font-extrabold tracking-[-1px] text-daily-ink-strong">
          {t('insights.title')}
        </Text>
        <Text className="mb-[22px] mt-[5px] text-sm text-daily-subtle">{t('insights.description')}</Text>

        {loading ? (
          <ActivityIndicator
            accessibilityLabel={t('insights.loading')}
            color={accentColor ?? '#6C63FF'}
            className="mt-[50px]"
          />
        ) : failed ? (
          <View className="mb-[14px] rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
            <Text className="text-[17px] font-extrabold text-daily-ink">{t('insights.unavailable')}</Text>
            <Text className="mt-[5px] text-xs text-daily-muted">{t('insights.loadError')}</Text>
            <Pressable
              accessibilityRole="button"
              className="mt-4 min-h-11 items-center justify-center rounded-xl bg-daily-accent px-4"
              onPress={() => {
                setLoading(true);
                setFailed(false);
                void loadProgress(() => true);
              }}
            >
              <Text className="font-bold text-white">{t('insights.retry')}</Text>
            </Pressable>
          </View>
        ) : progress.length === 0 ? (
          <View className="mt-2 items-center rounded-[24px] border border-daily-border bg-daily-surface px-6 py-8">
            <Text className="mb-4 text-[44px]">🌱</Text>
            <Text className="text-center text-xl font-extrabold text-daily-ink">
              {t('insights.emptyTitle')}
            </Text>
            <Text className="mt-2 text-center text-sm text-daily-muted">{t('insights.empty')}</Text>
            <Pressable
              accessibilityRole="button"
              className="mt-5 min-h-11 items-center justify-center rounded-full bg-daily-accent px-5"
              onPress={() => router.navigate('/')}
            >
              <Text className="font-bold text-white">{t('insights.startHabit')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View className="mb-[14px] gap-2">
              <Text accessibilityRole="header" className="mb-1 text-[17px] font-extrabold text-daily-ink">
                {t('insights.streakRecords')}
              </Text>
              <StreakRecord
                testID="best-all-habits-streak"
                label={t('insights.allHabitsCompleted')}
                value={formatDays(bestAllHabitsStreak)}
              />
              <StreakRecord
                testID="best-single-habit-streak"
                label={t('insights.singleHabit')}
                value={formatDays(bestSingleHabit?.streak ?? 0)}
                habitName={bestSingleHabit?.habit.title}
              />
            </View>
            <View className="mb-[14px] rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
              <Text className="text-[17px] font-extrabold text-daily-ink">{t('insights.thisWeek')}</Text>
              <Text className="mt-[5px] text-xs text-daily-muted">{t('insights.scheduledProgress')}</Text>
              <View className="mt-5 h-32 flex-row items-end justify-between">
                {weekProgress.map(({ date, scheduled, completed }) => {
                  const ratio = scheduled === 0 ? 0 : completed / scheduled;
                  const day = formatDateOnly(date, { weekday: 'short' }, language);
                  return (
                    <View key={date} className="h-full flex-1 items-center justify-end">
                      <Text className="mb-[7px] text-xs text-daily-muted">
                        {scheduled
                          ? `${new Intl.NumberFormat(language).format(completed)}/${new Intl.NumberFormat(language).format(scheduled)}`
                          : '—'}
                      </Text>
                      <View
                        accessible
                        accessibilityRole="progressbar"
                        accessibilityLabel={t('insights.dayProgress', {
                          day,
                          completed: new Intl.NumberFormat(language).format(completed),
                          scheduled: new Intl.NumberFormat(language).format(scheduled),
                        })}
                        accessibilityValue={{ min: 0, max: Math.max(scheduled, 1), now: completed }}
                        className="h-[74px] w-[18px] justify-end overflow-hidden rounded-full bg-daily-border"
                      >
                        <View
                          className="w-full rounded-full bg-daily-accent"
                          style={{ height: `${Math.max(ratio * 100, ratio > 0 ? 12 : 0)}%` }}
                        />
                      </View>
                      <Text
                        className={`mt-2 text-xs uppercase ${date === today ? 'font-extrabold text-daily-accent-dark' : 'text-daily-muted'}`}
                      >
                        {day}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
            <View className="mb-[14px] rounded-[22px] border border-daily-border bg-daily-surface p-[19px]">
              <Text className="text-[17px] font-extrabold text-daily-ink">
                {t('insights.currentStreaks')}
              </Text>
              {progress.length === 0 ? (
                <Text className="mt-[5px] text-xs text-daily-muted">{t('insights.empty')}</Text>
              ) : (
                progress.map(({ habit }, index) => (
                  <View
                    key={habit.id}
                    testID={`current-streak-${habit.id}`}
                    className="mt-3 flex-row items-center gap-2.5 border-t border-daily-divider pt-3"
                  >
                    <Text className="text-[19px]">{habit.emoji}</Text>
                    <Text numberOfLines={1} className="flex-1 text-[13px] font-semibold text-daily-body">
                      {habit.title}
                    </Text>
                    <Text className="text-xs font-extrabold text-daily-accent-dark">
                      {t('insights.days', {
                        count: streaks[index]?.current ?? 0,
                        formattedCount: new Intl.NumberFormat(language).format(streaks[index]?.current ?? 0),
                      })}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </StyledSafeAreaView>
  );
}
