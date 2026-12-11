import { fireEvent, render } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';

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
