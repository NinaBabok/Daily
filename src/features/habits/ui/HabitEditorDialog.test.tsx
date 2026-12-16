import { fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Platform } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

import type { HabitDraft } from '../domain/types';
import { HabitEditorDialog, HabitEditorForm } from './HabitEditorDialog';

jest.mock('uniwind', () => ({
  withUniwind: (component: unknown) => component,
  useCSSVariable: (name: string) =>
    ({
      '--color-daily-accent': '#6C63FF',
      '--color-daily-surface': '#FFFFFF',
      '--color-daily-border-strong': '#E8E6EF',
      '--color-daily-muted': '#898696',
    })[name],
}));
jest.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: { open: jest.fn() },
}));

const draft: HabitDraft = {
  title: 'Read',
  description: 'Ten pages',
  emoji: '📖',
  colorHex: '#6C63FF',
  timeOfDay: 'evening',
  scheduledDays: [1, 2, 3, 4, 5],
  reminderTime: null,
};
const originalPlatform = Platform.OS;

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
});

const renderEditor = async (mode: 'create' | 'edit' = 'edit') => {
  const onDraftChange = jest.fn<(nextDraft: HabitDraft) => void>();
  const onClose = jest.fn<() => void>();
  const onSave = jest.fn<() => void>();
  const result = await render(
    <HabitEditorForm
      mode={mode}
      draft={draft}
      error=""
      saving={false}
      onDraftChange={onDraftChange}
      onClose={onClose}
      onSave={onSave}
    />,
  );
  return { ...result, onDraftChange, onClose, onSave };
};

describe('HabitEditorDialog', () => {
  it('keeps the close action available in the modal', async () => {
    const onClose = jest.fn<() => void>();
    const { getByRole } = await render(
      <HabitEditorDialog
        visible
        mode="create"
        draft={draft}
        error=""
        saving={false}
        onDraftChange={jest.fn<(nextDraft: HabitDraft) => void>()}
        onClose={onClose}
        onSave={jest.fn<() => void>()}
      />,
    );

    await fireEvent.press(getByRole('button', { name: 'Close habit editor' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the edit form values and invokes save and close actions', async () => {
    const { getByText, getByLabelText, getByRole, onClose, onSave } = await renderEditor();

    expect(getByText('Edit habit')).toBeTruthy();
    expect(getByLabelText('Habit name').props.value).toBe('Read');
    expect(getByLabelText('Habit description').props.value).toBe('Ten pages');
    expect(getByLabelText('Choose Monday').props.accessibilityState.selected).toBe(true);

    await fireEvent.press(getByRole('button', { name: 'Save changes' }));
    await fireEvent.press(getByRole('button', { name: 'Close habit editor' }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('emits updated draft values when fields and options change', async () => {
    const { getByLabelText, onDraftChange, queryByLabelText } = await renderEditor('create');

    await fireEvent.changeText(getByLabelText('Habit name'), 'Walk');
    await fireEvent.press(getByLabelText('Choose Saturday'));
    await fireEvent.press(getByLabelText('Choose Sunday'));

    expect(onDraftChange).toHaveBeenNthCalledWith(1, { ...draft, title: 'Walk' });
    expect(onDraftChange).toHaveBeenNthCalledWith(2, {
      ...draft,
      scheduledDays: [1, 2, 3, 4, 5, 6],
    });
    expect(onDraftChange).toHaveBeenNthCalledWith(3, {
      ...draft,
      scheduledDays: [0, 1, 2, 3, 4, 5],
    });
    expect(queryByLabelText('Choose Blue color')).toBeNull();
  });

  it('lets the user leave time of day unselected', async () => {
    const { getByLabelText, queryByLabelText, onDraftChange } = await renderEditor();

    expect(queryByLabelText('Choose Any time')).toBeNull();
    expect(getByLabelText('Choose Evening time').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(getByLabelText('Choose Evening time'));

    expect(onDraftChange).toHaveBeenCalledWith({ ...draft, timeOfDay: 'anytime' });
  });

  it('keeps the emoji selection compact and preserves previously chosen emojis', async () => {
    const { getByLabelText, onDraftChange } = await renderEditor('create');

    await fireEvent.press(getByLabelText('Choose 💧 emoji'));

    expect(onDraftChange).toHaveBeenCalledWith({ ...draft, emoji: '💧' });

    const { getByLabelText: getEditedEmoji } = await render(
      <HabitEditorForm
        mode="edit"
        draft={{ ...draft, emoji: '🧹' }}
        error=""
        saving={false}
        onDraftChange={onDraftChange}
        onClose={jest.fn<() => void>()}
        onSave={jest.fn<() => void>()}
      />,
    );
    expect(getEditedEmoji('Choose 🧹 emoji').props.accessibilityState.selected).toBe(true);
  });

  it('lets the user opt into a reminder with a default time', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const { getByTestId, onDraftChange } = await renderEditor();

    expect(getByTestId('habit-reminder-switch').props.trackColorForTrue).toBe('#6C63FF');
    expect(getByTestId('habit-reminder-switch').props.trackColorForFalse).toBe('#E8E6EF');
    await fireEvent(getByTestId('habit-reminder-switch'), 'valueChange', true);

    expect(onDraftChange).toHaveBeenCalledWith({
      ...draft,
      reminderTime: { hour: 9, minute: 0 },
    });
  });

  it('shows the saved reminder in 24-hour format and opens a 24-hour spinner', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const reminderDraft = { ...draft, reminderTime: { hour: 9, minute: 15 } };
    const onDraftChange = jest.fn<(nextDraft: HabitDraft) => void>();
    const { getByRole } = await render(
      <HabitEditorForm
        mode="edit"
        draft={reminderDraft}
        error=""
        saving={false}
        onDraftChange={onDraftChange}
        onClose={jest.fn<() => void>()}
        onSave={jest.fn<() => void>()}
      />,
    );

    await fireEvent.press(getByRole('button', { name: 'Choose reminder time, currently 09:15' }));

    expect(DateTimePickerAndroid.open).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'time', display: 'spinner', is24Hour: true }),
    );
    const selectedTime = new Date(2026, 11, 12, 21, 15);
    jest
      .mocked(DateTimePickerAndroid.open)
      .mock.calls[0]?.[0].onValueChange?.(
        { nativeEvent: { timestamp: selectedTime.getTime(), utcOffset: 0 } },
        selectedTime,
      );

    expect(onDraftChange).toHaveBeenCalledWith({
      ...reminderDraft,
      reminderTime: { hour: 21, minute: 15 },
    });
  });

  it('exposes validation errors and disables editing while saving', async () => {
    const { getByText, getByLabelText, getByRole } = await render(
      <HabitEditorForm
        mode="edit"
        draft={draft}
        error="Enter a habit name."
        saving
        onDraftChange={jest.fn<(nextDraft: HabitDraft) => void>()}
        onClose={jest.fn<() => void>()}
        onSave={jest.fn<() => void>()}
      />,
    );

    expect(getByText('Enter a habit name.')).toBeTruthy();
    expect(getByLabelText('Habit name').props.editable).toBe(false);
    expect(getByLabelText('Close habit editor').props.accessibilityState.disabled).toBe(true);
    expect(getByRole('button', { name: 'Saving…' }).props.accessibilityState.disabled).toBe(true);
  });
});
