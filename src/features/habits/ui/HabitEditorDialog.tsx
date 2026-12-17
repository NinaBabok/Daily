import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { useCSSVariable, withUniwind } from 'uniwind';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HABIT_TIMES_OF_DAY, type HabitDraft, type Weekday } from '../domain/types';
import { MAX_DAILY_TARGET } from '../domain/rules';
import { formatReminderTime } from '@/src/features/reminders/domain/reminderPreferences';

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

const emojis: readonly string[] = ['✨', '📖', '💧', '🏃', '🧘', '🥗', '✍️', '🌿'];
const StyledSafeAreaView = withUniwind(SafeAreaView);
const weekdays: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 0];

function weekdayDate(weekday: Weekday): Date {
  return new Date(2024, 0, weekday === 0 ? 7 : weekday, 12);
}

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
      <StyledSafeAreaView edges={['top']} className="flex-1 justify-end bg-[rgba(27,24,39,0.42)]">
        <KeyboardAvoidingView
          className="flex-1 justify-end"
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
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
        </KeyboardAvoidingView>
      </StyledSafeAreaView>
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
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const accentColor = useCSSVariable('--color-daily-accent') ?? '#6C63FF';
  const placeholderColor = useCSSVariable('--color-daily-muted');
  const surfaceColor = useCSSVariable('--color-daily-surface') ?? '#FFFFFF';
  const switchTrackOffColor = useCSSVariable('--color-daily-border-strong') ?? '#E8E6EF';
  const formattedReminderTime = draft.reminderTime === null ? null : formatReminderTime(draft.reminderTime);
  const availableEmojis = emojis.includes(draft.emoji) ? emojis : [draft.emoji, ...emojis];
  const dailyTarget = draft.dailyTarget ?? 1;
  const updateDraft = <K extends keyof HabitDraft>(key: K, value: HabitDraft[K]) => {
    onDraftChange({ ...draft, [key]: value });
  };
  const renderTargetStep = (step: -1 | 1) => {
    const disabled = saving || (step === -1 ? dailyTarget <= 1 : dailyTarget >= MAX_DAILY_TARGET);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(step === -1 ? 'editor.decreaseDailyTarget' : 'editor.increaseDailyTarget')}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => updateDraft('dailyTarget', Math.min(dailyTarget + step, MAX_DAILY_TARGET))}
        className={`h-12 min-w-12 items-center justify-center rounded-xl bg-daily-accent-soft ${disabled ? 'opacity-50' : ''}`}
      >
        <Text className="text-xl font-bold text-daily-accent-dark">{step === -1 ? '−' : '+'}</Text>
      </Pressable>
    );
  };

  return (
    <View className="max-h-full rounded-t-[28px] bg-daily-surface">
      <View className="flex-row items-center justify-between px-6 pb-3 pt-6">
        <Text className="text-2xl font-extrabold text-daily-ink">
          {mode === 'create' ? t('editor.newTitle') : t('editor.editTitle')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('editor.close')}
          disabled={saving}
          onPress={onClose}
          className="h-12 w-12 items-center justify-center"
        >
          <Text className="text-[30px] leading-8 text-daily-muted">×</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerClassName="px-6 pb-[38px]"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        <Text className="mb-2 mt-3 text-xs font-bold tracking-[1.4px] text-daily-subtle">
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

        <Text className="mb-2 mt-3 text-xs font-bold tracking-[1.4px] text-daily-subtle">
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

        <Text className="mb-2 mt-3 text-xs font-bold tracking-[1.4px] text-daily-subtle">
          {t('editor.emoji')}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {availableEmojis.map((emoji) => (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={t('editor.chooseEmoji', { emoji })}
              accessibilityState={{ selected: draft.emoji === emoji }}
              disabled={saving}
              onPress={() => updateDraft('emoji', emoji)}
              className={`h-12 w-12 items-center justify-center rounded-xl border ${draft.emoji === emoji ? 'border-daily-accent bg-daily-accent-soft' : 'border-daily-border-strong'}`}
            >
              <Text className="text-xl">{emoji}</Text>
            </Pressable>
          ))}
        </View>

        <Text className="mb-2 mt-3 text-xs font-bold tracking-[1.4px] text-daily-subtle">
          {t('editor.schedule')}
        </Text>
        <View className="flex-row items-center gap-1">
          {weekdays.map((weekday) => {
            const date = weekdayDate(weekday);
            const dayName = date.toLocaleDateString(language, { weekday: 'long' });
            const dayLabel = date.toLocaleDateString(language, { weekday: 'narrow' });
            const selected = draft.scheduledDays.includes(weekday);
            return (
              <Pressable
                key={weekday}
                accessibilityRole="button"
                accessibilityLabel={t('editor.chooseWeekday', { day: dayName })}
                accessibilityState={{ selected }}
                disabled={saving}
                onPress={() =>
                  updateDraft(
                    'scheduledDays',
                    selected
                      ? draft.scheduledDays.filter((day) => day !== weekday)
                      : [...draft.scheduledDays, weekday].sort((left, right) => left - right),
                  )
                }
                className={`h-11 min-w-9 flex-1 items-center justify-center rounded-xl border ${selected ? 'border-daily-accent bg-daily-accent-soft' : 'border-daily-border-strong'}`}
              >
                <Text
                  className={`text-sm font-bold ${selected ? 'text-daily-accent-dark' : 'text-daily-subtle'}`}
                >
                  {dayLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {errorField === 'scheduledDays' && <FieldError message={error} />}

        <Text className="mb-2 mt-3 text-xs font-bold tracking-[1.4px] text-daily-subtle">
          {t('editor.timeOfDay')}
        </Text>
        <View className="flex-row flex-wrap items-center gap-2">
          {HABIT_TIMES_OF_DAY.map((timeOfDay) => {
            const selected = draft.timesOfDay.includes(timeOfDay);
            return (
              <Pressable
                key={timeOfDay}
                accessibilityRole="checkbox"
                accessibilityLabel={t('editor.chooseTime', { time: t(`editor.${timeOfDay}`) })}
                accessibilityState={{ checked: selected }}
                disabled={saving}
                onPress={() =>
                  updateDraft(
                    'timesOfDay',
                    HABIT_TIMES_OF_DAY.filter((time) =>
                      time === timeOfDay ? !selected : draft.timesOfDay.includes(time),
                    ),
                  )
                }
                className={`min-h-[42px] flex-1 items-center justify-center rounded-xl border ${selected ? 'border-daily-accent bg-daily-accent-soft' : 'border-daily-border-strong'}`}
              >
                <Text
                  className={`text-xs font-semibold ${selected ? 'text-daily-accent-dark' : 'text-daily-subtle'}`}
                >
                  {t(`editor.${timeOfDay}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text className="mt-2 text-xs leading-5 text-daily-muted">{t('editor.timeOfDayOptional')}</Text>
        {errorField === 'timesOfDay' && <FieldError message={error} />}

        <Text className="mt-5 text-sm font-semibold text-daily-ink">{t('editor.dailyTarget')}</Text>
        <Text className="mb-2 mt-1 text-sm text-daily-muted">{t('editor.dailyTargetHint')}</Text>
        <View className="flex-row items-center gap-2">
          {renderTargetStep(-1)}
          <TextInput
            testID="habit-daily-target"
            accessibilityLabel={t('editor.dailyTarget')}
            accessibilityHint={errorField === 'dailyTarget' ? error : undefined}
            editable={!saving}
            inputMode="numeric"
            selectTextOnFocus
            maxLength={String(MAX_DAILY_TARGET).length}
            onChangeText={(value) => {
              if (/^\d*$/.test(value)) {
                updateDraft('dailyTarget', Number(value));
              }
            }}
            className={`min-h-12 min-w-20 rounded-xl border px-2 text-center text-base text-daily-ink ${errorField === 'dailyTarget' ? 'border-daily-danger' : 'border-daily-border-strong'}`}
            value={dailyTarget === 0 ? '' : String(dailyTarget)}
          />
          {renderTargetStep(1)}
        </View>
        {errorField === 'dailyTarget' && <FieldError message={error} />}

        {Platform.OS === 'android' && (
          <View className="mt-5 border-t border-daily-divider pt-4">
            <Text className="mb-1 text-xs font-bold tracking-[1.4px] text-daily-subtle">
              {t('editor.reminderTitle')}
            </Text>
            <View className="flex-row items-center justify-between gap-4">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-daily-ink">{t('editor.enableReminder')}</Text>
                <Text className="mt-1 text-xs text-daily-muted">{t('editor.reminderDescription')}</Text>
              </View>
              <Switch
                testID="habit-reminder-switch"
                accessibilityLabel={t('editor.enableReminder')}
                accessibilityHint={t('editor.reminderDescription')}
                accessibilityRole="switch"
                accessibilityState={{ checked: draft.reminderTime !== null, disabled: saving }}
                disabled={saving}
                ios_backgroundColor={switchTrackOffColor}
                onValueChange={(enabled) =>
                  updateDraft('reminderTime', enabled ? (draft.reminderTime ?? { hour: 9, minute: 0 }) : null)
                }
                thumbColor={surfaceColor}
                trackColor={{ false: switchTrackOffColor, true: accentColor }}
                value={draft.reminderTime !== null}
              />
            </View>
            {draft.reminderTime !== null && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('editor.chooseReminderTime', {
                  time: formattedReminderTime,
                })}
                disabled={saving}
                onPress={() => {
                  const value = new Date();
                  value.setHours(draft.reminderTime?.hour ?? 9, draft.reminderTime?.minute ?? 0, 0, 0);
                  DateTimePickerAndroid.open({
                    value,
                    mode: 'time',
                    display: 'spinner',
                    is24Hour: true,
                    onValueChange: (_event, selectedTime) =>
                      updateDraft('reminderTime', {
                        hour: selectedTime.getHours(),
                        minute: selectedTime.getMinutes(),
                      }),
                  });
                }}
                className="mt-3 min-h-11 flex-row items-center justify-between rounded-xl border border-daily-border-strong px-4"
              >
                <Text className="text-sm text-daily-muted">{t('editor.reminderTime')}</Text>
                <Text className="text-sm font-semibold text-daily-accent-dark">{formattedReminderTime}</Text>
              </Pressable>
            )}
            {draft.reminderTime !== null && (
              <Text className="mt-2 text-xs leading-5 text-daily-muted">
                {t('editor.reminderDeliveryNote')}
              </Text>
            )}
            {errorField === 'reminderTime' && <FieldError message={error} />}
          </View>
        )}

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
      </ScrollView>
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
