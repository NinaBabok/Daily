import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { addDays } from '../domain/date';
import type { DateOnly } from '../domain/types';

interface DateSelectorStripProps {
  readonly selectedDate: DateOnly;
  readonly onSelectDate: (date: DateOnly) => void;
  readonly getDayStatus: (date: DateOnly) => 'pending' | 'complete' | null;
}

const visibleOffsets = [-3, -2, -1, 0, 1, 2, 3] as const;

function localDate(date: DateOnly): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function formatDateOnly(date: DateOnly, options: Intl.DateTimeFormatOptions, language = 'en'): string {
  return localDate(date).toLocaleDateString(language, options);
}

export function DateSelectorStrip({ selectedDate, onSelectDate, getDayStatus }: DateSelectorStripProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const dates = visibleOffsets.map((offset) => addDays(selectedDate, offset));

  const moveSelection = (offset: -1 | 1) => {
    onSelectDate(addDays(selectedDate, offset));
  };

  return (
    <View className="mb-[18px] flex-row items-center justify-between">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('date.previousDay')}
        onPress={() => moveSelection(-1)}
        className="h-[62px] w-11 items-center justify-center"
      >
        <Text className="text-[28px] leading-8 text-daily-subtle">‹</Text>
      </Pressable>
      <View className="flex-1 flex-row justify-around gap-[5px]">
        {dates.map((date) => {
          const dateValue = localDate(date);
          const weekday = formatDateOnly(date, { weekday: 'short' }, language);
          const day = dateValue.getDate();
          const selected = date === selectedDate;
          const status = getDayStatus(date);
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityLabel={t('date.selectDate', {
                date: formatDateOnly(date, { weekday: 'long', month: 'long', day: 'numeric' }, language),
              })}
              accessibilityHint={
                status === 'pending'
                  ? t('date.pendingTasks')
                  : status === 'complete'
                    ? t('date.allTasksComplete')
                    : undefined
              }
              accessibilityState={{ selected }}
              onPress={() => onSelectDate(date)}
              className={`h-[62px] min-w-0 flex-1 items-center justify-center gap-[2px] rounded-[14px] ${selected ? 'bg-daily-selected' : ''}`}
            >
              <Text
                className={`text-[10px] font-semibold uppercase ${selected ? 'text-white' : 'text-daily-muted'}`}
              >
                {weekday}
              </Text>
              <Text className={`text-sm font-bold ${selected ? 'text-white' : 'text-daily-ink'}`}>{day}</Text>
              {status === 'pending' ? (
                <View
                  testID={`calendar-marker-${date}`}
                  className={`h-1 w-1 rounded-full ${selected ? 'bg-white' : 'bg-daily-accent'}`}
                />
              ) : status === 'complete' ? (
                <Text
                  testID={`calendar-marker-${date}`}
                  className={`text-[10px] font-extrabold leading-3 ${selected ? 'text-white' : 'text-daily-accent-dark'}`}
                >
                  ✓
                </Text>
              ) : (
                <View className="h-1 w-1" />
              )}
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('date.nextDay')}
        onPress={() => moveSelection(1)}
        className="h-[62px] w-11 items-center justify-center"
      >
        <Text className="text-[28px] leading-8 text-daily-subtle">›</Text>
      </Pressable>
    </View>
  );
}
