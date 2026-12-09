import { fireEvent, render } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';

import type { DateOnly } from '../domain/types';
import { DateSelectorStrip, formatDateOnly } from './DateSelectorStrip';

describe('DateSelectorStrip', () => {
  it('selects earlier dates and exposes the selected date accessibly', async () => {
    const today = '2025-12-10' as DateOnly;
    const onSelectDate = jest.fn<(date: DateOnly) => void>();
    const { getByLabelText } = await render(
      <DateSelectorStrip today={today} selectedDate={today} onSelectDate={onSelectDate} />,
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

  it('does not allow moving to a future date', async () => {
    const today = '2025-12-10' as DateOnly;
    const onSelectDate = jest.fn<(date: DateOnly) => void>();
    const { getByLabelText } = await render(
      <DateSelectorStrip today={today} selectedDate={today} onSelectDate={onSelectDate} />,
    );
    const nextDayButton = getByLabelText('Next day');

    expect(nextDayButton.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(nextDayButton);

    expect(onSelectDate).not.toHaveBeenCalled();
  });
});
