import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { addDays, compareDateOnly } from '../domain/date';
import type { DateOnly } from '../domain/types';

interface DateSelectorStripProps {
  readonly today: DateOnly;
  readonly selectedDate: DateOnly;
  readonly onSelectDate: (date: DateOnly) => void;
}

const visibleOffsets = [-3, -2, -1, 0, 1, 2, 3] as const;

function localDate(date: DateOnly): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function formatDateOnly(date: DateOnly, options: Intl.DateTimeFormatOptions, language = 'en'): string {
  return localDate(date).toLocaleDateString(language, options);
}

export function DateSelectorStrip({ today, selectedDate, onSelectDate }: DateSelectorStripProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const dates = visibleOffsets
    .map((offset) => addDays(selectedDate, offset))
    .filter((date) => compareDateOnly(date, today) <= 0);

  const moveSelection = (offset: -1 | 1) => {
    const nextDate = addDays(selectedDate, offset);
    if (compareDateOnly(nextDate, today) <= 0) {
      onSelectDate(nextDate);
    }
  };

  return (
    <View className="mb-[18px] flex-row items-center justify-between">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('date.previousDay')}
        onPress={() => moveSelection(-1)}
        className="h-[54px] w-11 items-center justify-center"
      >
        <Text className="text-[28px] leading-8 text-daily-subtle">‹</Text>
      </Pressable>
      <View className="flex-1 flex-row justify-around gap-[5px]">
        {dates.map((date) => {
          const dateValue = localDate(date);
          const weekday = formatDateOnly(date, { weekday: 'short' }, language);
          const day = dateValue.getDate();
          const selected = date === selectedDate;
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityLabel={t('date.selectDate', {
                date: formatDateOnly(date, { weekday: 'long', month: 'long', day: 'numeric' }, language),
              })}
              accessibilityState={{ selected }}
              onPress={() => onSelectDate(date)}
              className={`h-[54px] min-w-0 flex-1 items-center justify-center gap-[3px] rounded-[14px] ${selected ? 'bg-daily-selected' : ''}`}
            >
              <Text
                className={`text-[10px] font-semibold uppercase ${selected ? 'text-white' : 'text-daily-muted'}`}
              >
                {weekday}
              </Text>
              <Text className={`text-sm font-bold ${selected ? 'text-white' : 'text-daily-ink'}`}>{day}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('date.nextDay')}
        accessibilityState={{ disabled: selectedDate === today }}
        disabled={selectedDate === today}
        onPress={() => moveSelection(1)}
        className="h-[54px] w-11 items-center justify-center"
      >
        <Text
          className={`text-[28px] leading-8 ${selectedDate === today ? 'text-daily-disabled' : 'text-daily-subtle'}`}
        >
          ›
        </Text>
      </Pressable>
    </View>
  );
}
