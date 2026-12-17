import { act, fireEvent, render } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { Animated, PanResponder } from 'react-native';
import type { GestureResponderEvent, PanResponderGestureState } from 'react-native';

import type { DateOnly } from '../domain/types';
import { DateSelectorStrip, formatDateOnly } from './DateSelectorStrip';

describe('DateSelectorStrip', () => {
  it('selects earlier dates and exposes the selected date accessibly', async () => {
    const today = '2025-12-10' as DateOnly;
    const onSelectDate = jest.fn<(date: DateOnly) => void>();
    const { getByLabelText } = await render(
      <DateSelectorStrip selectedDate={today} onSelectDate={onSelectDate} getDayStatus={() => null} />,
    );
    const currentDate = formatDateOnly(today, { weekday: 'long', month: 'long', day: 'numeric' });
    const previousDate = '2025-12-09' as DateOnly;
    const previousDateLabel = formatDateOnly(previousDate, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });

    expect(getByLabelText(`Select ${currentDate}`).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(getByLabelText(`Select ${previousDateLabel}`));

    expect(onSelectDate).toHaveBeenCalledWith(previousDate);
  });

  it('allows selecting and moving to future dates', async () => {
    const today = '2025-12-10' as DateOnly;
    const onSelectDate = jest.fn<(date: DateOnly) => void>();
    const { getByLabelText } = await render(
      <DateSelectorStrip selectedDate={today} onSelectDate={onSelectDate} getDayStatus={() => null} />,
    );
    const nextDayButton = getByLabelText('Next day');
    const tomorrow = '2025-12-11' as DateOnly;
    const tomorrowLabel = formatDateOnly(tomorrow, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });

    await fireEvent.press(nextDayButton);
    await fireEvent.press(getByLabelText(`Select ${tomorrowLabel}`));

    expect(onSelectDate).toHaveBeenNthCalledWith(1, tomorrow);
    expect(onSelectDate).toHaveBeenNthCalledWith(2, tomorrow);
  });

  it('browses in either direction without changing the open date until a date is tapped', async () => {
    const today = '2025-12-10' as DateOnly;
    const tomorrow = '2025-12-11' as DateOnly;
    const laterDate = '2025-12-14' as DateOnly;
    const labelFor = (date: DateOnly) =>
      `Select ${formatDateOnly(date, { weekday: 'long', month: 'long', day: 'numeric' })}`;
    const onSelectDate = jest.fn<(date: DateOnly) => void>();
    const createResponder = jest.spyOn(PanResponder, 'create');
    const slide = jest.spyOn(Animated, 'timing').mockImplementation(() => ({
      start: (callback) => callback?.({ finished: true }),
      stop: () => undefined,
      reset: () => undefined,
    }));
    const { getByTestId, getByRole, queryByRole } = await render(
      <DateSelectorStrip selectedDate={today} onSelectDate={onSelectDate} getDayStatus={() => null} />,
    );
    await act(() => {
      getByTestId('date-selector-strip').props.onLayout({
        nativeEvent: { layout: { width: 280, height: 62, x: 0, y: 0 } },
      });
    });
    const responder = createResponder.mock.calls.at(-1)?.[0];
    expect(responder).toBeDefined();
    const event = {} as GestureResponderEvent;
    const gesture: PanResponderGestureState = {
      stateID: 1,
      moveX: 0,
      moveY: 0,
      x0: 0,
      y0: 0,
      dx: -25,
      dy: 2,
      vx: -0.1,
      vy: 0,
      numberActiveTouches: 1,
    };
    expect(responder?.onMoveShouldSetPanResponder?.(event, gesture)).toBe(true);
    expect(queryByRole('button', { name: labelFor(laterDate) })).toBeNull();
    await act(() => {
      responder?.onPanResponderMove?.(event, gesture);
      responder?.onPanResponderRelease?.(event, gesture);
    });
    expect(getByRole('button', { name: labelFor(laterDate) })).toBeTruthy();
    expect(getByRole('button', { name: labelFor(today) }).props.accessibilityState.selected).toBe(true);
    expect(slide).toHaveBeenLastCalledWith(
      expect.any(Animated.Value),
      expect.objectContaining({ toValue: -40 }),
    );

    const updatedResponder = createResponder.mock.calls.at(-1)?.[0];
    await act(() => updatedResponder?.onPanResponderRelease?.(event, { ...gesture, dx: 12, vx: 0.6 }));
    expect(queryByRole('button', { name: labelFor(laterDate) })).toBeNull();

    const centeredResponder = createResponder.mock.calls.at(-1)?.[0];
    expect(centeredResponder?.onMoveShouldSetPanResponder?.(event, { ...gesture, dx: 10, dy: 80 })).toBe(
      false,
    );
    await act(() => centeredResponder?.onPanResponderRelease?.(event, { ...gesture, dx: 10, vx: 0.1 }));
    expect(queryByRole('button', { name: labelFor(laterDate) })).toBeNull();

    const longDrag = { ...gesture, dx: -220 };
    await act(() => {
      centeredResponder?.onPanResponderMove?.(event, longDrag);
      centeredResponder?.onPanResponderRelease?.(event, longDrag);
    });
    expect(slide).toHaveBeenLastCalledWith(
      expect.any(Animated.Value),
      expect.objectContaining({ toValue: -120 }),
    );
    expect(getByRole('button', { name: labelFor('2025-12-16' as DateOnly) })).toBeTruthy();
    expect(getByRole('button', { name: labelFor(today) }).props.accessibilityState.selected).toBe(true);
    expect(onSelectDate).not.toHaveBeenCalled();
    await fireEvent.press(getByRole('button', { name: labelFor(tomorrow) }));
    expect(onSelectDate).toHaveBeenCalledWith(tomorrow);
  });

  it('shows pending and complete markers with accessible status hints', async () => {
    const today = '2025-12-10' as DateOnly;
    const previousDay = '2025-12-09' as DateOnly;
    const onSelectDate = jest.fn<(date: DateOnly) => void>();
    const { getByLabelText, getByTestId } = await render(
      <DateSelectorStrip
        selectedDate={today}
        onSelectDate={onSelectDate}
        getDayStatus={(date) => (date === today ? 'pending' : date === previousDay ? 'complete' : null)}
      />,
    );
    const currentDateLabel = formatDateOnly(today, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
    const previousDateLabel = formatDateOnly(previousDay, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });

    expect(getByTestId(`calendar-marker-${today}`)).toBeTruthy();
    expect(getByTestId(`calendar-marker-${previousDay}`)).toBeTruthy();
    expect(getByLabelText(`Select ${currentDateLabel}`).props.accessibilityHint).toBe(
      'Scheduled habits still to complete',
    );
    expect(getByLabelText(`Select ${previousDateLabel}`).props.accessibilityHint).toBe(
      'All scheduled habits complete',
    );
  });
});
