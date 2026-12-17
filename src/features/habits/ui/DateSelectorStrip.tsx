import { useLayoutEffect, useMemo, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { addDays } from '../domain/date';
import type { DateOnly } from '../domain/types';

interface DateSelectorStripProps {
  readonly selectedDate: DateOnly;
  readonly onSelectDate: (date: DateOnly) => void;
  readonly getDayStatus: (date: DateOnly) => 'pending' | 'complete' | null;
}

const visibleDayCount = 7;
const maxSwipeDays = 3;
const dateOffsets = Array.from(
  { length: visibleDayCount + 2 * maxSwipeDays },
  (_, index) => index - maxSwipeDays - Math.floor(visibleDayCount / 2),
);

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
  const [stripWidth, setStripWidth] = useState(0);
  const [translation] = useState(() => new Animated.Value(0));
  const [animating, setAnimating] = useState(false);
  const [browsing, setBrowsing] = useState<{ selected: DateOnly; center: DateOnly } | null>(null);
  if (browsing && browsing.selected !== selectedDate) {
    setBrowsing(null);
  }
  const centerDate = browsing?.center ?? selectedDate;
  const cellWidth = stripWidth / visibleDayCount;
  const dates = dateOffsets.map((offset) => addDays(centerDate, offset));

  useLayoutEffect(() => {
    translation.setValue(0);
  }, [centerDate, selectedDate, translation]);

  const cancelMotion = () => {
    translation.stopAnimation();
    translation.setValue(0);
    setAnimating(false);
    setBrowsing(null);
  };
  const moveSelection = (offset: -1 | 1) => {
    cancelMotion();
    onSelectDate(addDays(selectedDate, offset));
  };
  const panResponder = useMemo(() => {
    const settle = (offset: number) => {
      setAnimating(true);
      Animated.timing(translation, {
        toValue: -offset * cellWidth,
        duration: 160,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        setAnimating(false);
        if (finished && offset !== 0) {
          setBrowsing({ selected: selectedDate, center: addDays(centerDate, offset) });
        }
      });
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        !animating &&
        cellWidth > 0 &&
        Math.abs(gesture.dx) > 8 &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
      onPanResponderMove: (_event, gesture) => {
        const limit = maxSwipeDays * cellWidth;
        translation.setValue(Math.max(-limit, Math.min(limit, gesture.dx)));
      },
      onPanResponderRelease: (_event, gesture) => {
        const shouldBrowse =
          Math.abs(gesture.dx) >= cellWidth * 0.35 ||
          (Math.abs(gesture.dx) >= 12 && Math.abs(gesture.vx) >= 0.45);
        const direction = gesture.dx < 0 ? 1 : -1;
        const days = Math.min(maxSwipeDays, Math.max(1, Math.round(Math.abs(gesture.dx) / cellWidth)));
        settle(shouldBrowse ? direction * days : 0);
      },
      onPanResponderTerminate: () => settle(0),
    });
  }, [animating, cellWidth, centerDate, selectedDate, translation]);

  return (
    <View className="mb-[18px] flex-row items-center justify-between">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('date.previousDay')}
        onPress={() => moveSelection(-1)}
        className="min-h-[62px] w-12 items-center justify-center"
      >
        <Text className="text-[28px] leading-8 text-daily-subtle">‹</Text>
      </Pressable>
      <View
        testID="date-selector-strip"
        className="flex-1 overflow-hidden"
        onLayout={(event) => setStripWidth(event.nativeEvent.layout.width)}
        {...panResponder.panHandlers}
      >
        <Animated.View
          className="flex-row"
          style={{
            width: cellWidth * dates.length,
            marginLeft: -maxSwipeDays * cellWidth,
            transform: [{ translateX: translation }],
          }}
        >
          {dates.map((date, index) => {
            const dateValue = localDate(date);
            const weekday = formatDateOnly(date, { weekday: 'short' }, language);
            const day = dateValue.getDate();
            const selected = date === selectedDate;
            const status = getDayStatus(date);
            const buffered = index < maxSwipeDays || index >= maxSwipeDays + visibleDayCount;
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityElementsHidden={buffered}
                importantForAccessibility={buffered ? 'no-hide-descendants' : 'auto'}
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
                onPress={() => {
                  cancelMotion();
                  onSelectDate(date);
                }}
                style={{ width: cellWidth }}
                className={`min-h-[62px] min-w-0 shrink-0 items-center justify-center gap-[2px] rounded-[14px] ${selected ? 'bg-daily-selected' : ''}`}
              >
                <Text
                  className={`text-xs font-semibold uppercase ${selected ? 'text-white' : 'text-daily-muted'}`}
                >
                  {weekday}
                </Text>
                <Text
                  className={`text-sm font-bold ${selected ? 'text-white' : 'text-daily-ink'}`}
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  {day}
                </Text>
                <View className="h-3 items-center justify-center">
                  {status === 'pending' ? (
                    <View
                      testID={`calendar-marker-${date}`}
                      className={`h-1 w-1 rounded-full ${selected ? 'bg-white' : 'bg-daily-accent'}`}
                    />
                  ) : status === 'complete' ? (
                    <Text
                      testID={`calendar-marker-${date}`}
                      maxFontSizeMultiplier={1}
                      style={{ includeFontPadding: false }}
                      className={`text-xs font-extrabold leading-3 ${selected ? 'text-white' : 'text-daily-accent-dark'}`}
                    >
                      ✓
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </Animated.View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('date.nextDay')}
        onPress={() => moveSelection(1)}
        className="min-h-[62px] w-12 items-center justify-center"
      >
        <Text className="text-[28px] leading-8 text-daily-subtle">›</Text>
      </Pressable>
    </View>
  );
}
