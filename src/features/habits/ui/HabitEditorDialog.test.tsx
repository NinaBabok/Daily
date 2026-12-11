import { fireEvent, render } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';

import type { HabitDraft } from '../domain/types';
import { HabitEditorForm } from './HabitEditorDialog';

jest.mock('uniwind', () => ({ useCSSVariable: () => '#898696' }));

const draft: HabitDraft = {
  title: 'Read',
  description: 'Ten pages',
  emoji: '📖',
  colorHex: '#6C63FF',
  timeOfDay: 'evening',
  scheduledDays: [1, 2, 3, 4, 5],
};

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
