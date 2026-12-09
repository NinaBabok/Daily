import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCSSVariable } from 'uniwind';

import type { HabitDraft } from '../domain/types';

interface HabitEditorDialogProps {
  readonly visible: boolean;
  readonly mode: 'create' | 'edit';
  readonly draft: HabitDraft;
  readonly error: string;
  readonly errorField?: keyof HabitDraft | null;
  readonly saving: boolean;
  readonly onDraftChange: (draft: HabitDraft) => void;
  readonly onClose: () => void;
  readonly onSave: () => void;
}

const emojis = ['✨', '📖', '💧', '🏃', '🧘', '🥗', '✍️', '🌿'] as const;
const colors = [
  { name: 'purple', value: '#6C63FF' },
  { name: 'blue', value: '#4285F4' },
  { name: 'teal', value: '#14B8A6' },
  { name: 'green', value: '#22A06B' },
  { name: 'orange', value: '#F08C36' },
  { name: 'pink', value: '#E6538A' },
] as const;
const timeOfDays = ['anytime', 'morning', 'afternoon', 'evening'] as const;
const frequencies = ['daily', 'weekdays', 'weekends'] as const;

export function HabitEditorDialog({
  visible,
  mode,
  draft,
  error,
  errorField,
  saving,
  onDraftChange,
  onClose,
  onSave,
}: HabitEditorDialogProps) {
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={visible}>
      <View className="flex-1 justify-end bg-[rgba(27,24,39,0.42)]">
        <KeyboardAvoidingView
          className="flex-1 justify-end"
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerClassName="flex-grow justify-end"
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
          >
            <HabitEditorForm
              mode={mode}
              draft={draft}
              error={error}
              errorField={errorField}
              saving={saving}
              onDraftChange={onDraftChange}
              onClose={onClose}
              onSave={onSave}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export function HabitEditorForm({
  mode,
  draft,
  error,
  errorField,
  saving,
  onDraftChange,
  onClose,
  onSave,
}: Omit<HabitEditorDialogProps, 'visible'>) {
  const { t } = useTranslation();
  const placeholderColor = useCSSVariable('--color-daily-muted');
  const updateDraft = <K extends keyof HabitDraft>(key: K, value: HabitDraft[K]) => {
    onDraftChange({ ...draft, [key]: value });
  };

  return (
    <View className="rounded-t-[28px] bg-daily-surface px-6 pb-[38px] pt-6">
      <View className="mb-3 flex-row items-center justify-between">
        <Text className="text-2xl font-extrabold text-daily-ink">
          {mode === 'create' ? t('editor.newTitle') : t('editor.editTitle')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('editor.close')}
          disabled={saving}
          onPress={onClose}
          className="h-10 w-10 items-center justify-center"
        >
          <Text className="text-[30px] leading-8 text-daily-muted">×</Text>
        </Pressable>
      </View>

      <Text className="mb-2 mt-3 text-[10px] font-bold tracking-[1.4px] text-daily-subtle">
        {t('editor.name')}
      </Text>
      <TextInput
        testID="habit-name-input"
        accessibilityLabel={t('editor.nameLabel')}
        accessibilityHint={errorField === 'title' ? error : undefined}
        autoFocus={mode === 'create'}
        editable={!saving}
        maxLength={80}
        onChangeText={(title) => updateDraft('title', title)}
        placeholder={t('editor.namePlaceholder')}
        placeholderTextColor={placeholderColor ?? '#898696'}
        className={`min-h-[52px] rounded-[15px] border px-[15px] text-[15px] text-daily-ink ${errorField === 'title' ? 'border-daily-danger' : 'border-daily-border-strong'}`}
        value={draft.title}
      />
      {errorField === 'title' && <FieldError message={error} />}

      <Text className="mb-2 mt-3 text-[10px] font-bold tracking-[1.4px] text-daily-subtle">
        {t('editor.note')}
      </Text>
      <TextInput
        accessibilityLabel={t('editor.descriptionLabel')}
        accessibilityHint={errorField === 'description' ? error : undefined}
        editable={!saving}
        maxLength={280}
        multiline
        onChangeText={(description) => updateDraft('description', description)}
        placeholder={t('editor.descriptionPlaceholder')}
        placeholderTextColor={placeholderColor ?? '#898696'}
        textAlignVertical="top"
        className={`min-h-[88px] rounded-[15px] border px-[15px] py-3 text-[15px] text-daily-ink ${errorField === 'description' ? 'border-daily-danger' : 'border-daily-border-strong'}`}
        value={draft.description}
      />
      {errorField === 'description' && <FieldError message={error} />}

      <Text className="mb-2 mt-3 text-[10px] font-bold tracking-[1.4px] text-daily-subtle">
        {t('editor.emoji')}
      </Text>
      <View className="flex-row flex-wrap items-center gap-2">
        {emojis.map((emoji) => (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            accessibilityLabel={t('editor.chooseEmoji', { emoji })}
            accessibilityState={{ selected: draft.emoji === emoji }}
            disabled={saving}
            onPress={() => updateDraft('emoji', emoji)}
            className={`h-[42px] w-[39px] items-center justify-center rounded-xl border ${draft.emoji === emoji ? 'border-daily-accent bg-daily-accent-soft' : 'border-daily-border-strong'}`}
          >
            <Text className="text-xl">{emoji}</Text>
          </Pressable>
        ))}
      </View>

      <Text className="mb-2 mt-3 text-[10px] font-bold tracking-[1.4px] text-daily-subtle">
        {t('editor.color')}
      </Text>
      <View className="flex-row flex-wrap items-center gap-2">
        {colors.map((color) => (
          <Pressable
            key={color.value}
            accessibilityRole="button"
            accessibilityLabel={t('editor.chooseColor', { color: t(`editor.${color.name}`) })}
            accessibilityState={{ selected: draft.colorHex.toUpperCase() === color.value }}
            disabled={saving}
            onPress={() => updateDraft('colorHex', color.value)}
            className={`h-[34px] w-[34px] rounded-xl border-[3px] ${draft.colorHex.toUpperCase() === color.value ? 'border-daily-ink' : 'border-daily-surface'}`}
            style={{ backgroundColor: color.value }}
          />
        ))}
      </View>
      {errorField === 'colorHex' && <FieldError message={error} />}

      <Text className="mb-2 mt-3 text-[10px] font-bold tracking-[1.4px] text-daily-subtle">
        {t('editor.timeOfDay')}
      </Text>
      <View className="flex-row flex-wrap items-center gap-2">
        {timeOfDays.map((timeOfDay) => (
          <Pressable
            key={timeOfDay}
            accessibilityRole="button"
            accessibilityLabel={t('editor.chooseTime', { time: t(`editor.${timeOfDay}`) })}
            accessibilityState={{ selected: draft.timeOfDay === timeOfDay }}
            disabled={saving}
            onPress={() => updateDraft('timeOfDay', timeOfDay)}
            className={`min-h-[42px] flex-1 items-center justify-center rounded-xl border ${draft.timeOfDay === timeOfDay ? 'border-daily-accent bg-daily-accent-soft' : 'border-daily-border-strong'}`}
          >
            <Text
              className={`text-xs font-semibold ${draft.timeOfDay === timeOfDay ? 'text-daily-accent-dark' : 'text-daily-subtle'}`}
            >
              {t(`editor.${timeOfDay === 'anytime' ? 'any' : timeOfDay}`)}
            </Text>
          </Pressable>
        ))}
      </View>
      {errorField === 'timeOfDay' && <FieldError message={error} />}

      <Text className="mb-2 mt-3 text-[10px] font-bold tracking-[1.4px] text-daily-subtle">
        {t('editor.schedule')}
      </Text>
      <View className="flex-row flex-wrap items-center gap-2">
        {frequencies.map((frequency) => (
          <Pressable
            key={frequency}
            accessibilityRole="button"
            accessibilityLabel={t('editor.chooseSchedule', { schedule: t(`editor.${frequency}`) })}
            accessibilityState={{ selected: draft.frequency === frequency }}
            disabled={saving}
            onPress={() => updateDraft('frequency', frequency)}
            className={`min-h-11 flex-1 items-center justify-center rounded-[13px] border ${draft.frequency === frequency ? 'border-daily-accent bg-daily-accent-soft' : 'border-daily-border-strong'}`}
          >
            <Text
              className={`text-xs font-semibold ${draft.frequency === frequency ? 'text-daily-accent-dark' : 'text-daily-subtle'}`}
            >
              {t(`editor.${frequency}`)}
            </Text>
          </Pressable>
        ))}
      </View>
      {errorField === 'frequency' && <FieldError message={error} />}

      {!!error && !errorField && (
        <Text accessibilityRole="alert" className="mt-3 text-[13px] text-daily-danger">
          {error}
        </Text>
      )}
      <Pressable
        testID="save-habit-button"
        accessibilityRole="button"
        disabled={saving}
        onPress={onSave}
        className={`mt-5 min-h-[50px] items-center justify-center rounded-2xl bg-daily-accent px-5 ${saving ? 'opacity-60' : ''}`}
      >
        <Text className="text-[15px] font-bold text-white">
          {saving ? t('editor.saving') : mode === 'create' ? t('editor.save') : t('editor.saveChanges')}
        </Text>
      </Pressable>
    </View>
  );
}

function FieldError({ message }: Readonly<{ message: string }>) {
  return (
    <Text accessibilityRole="alert" className="mt-2 text-[13px] text-daily-danger">
      {message}
    </Text>
  );
}
