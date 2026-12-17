import type { TFunction } from 'i18next';
import { MAX_DAILY_TARGET } from '../domain/rules';

export function localizeHabitError(message: string, translate: TFunction, language: string): string {
  if (message === 'Enter a habit name.') {
    return translate('editor.errorName');
  }
  if (message === 'Choose a valid color.') {
    return translate('editor.errorColor');
  }
  if (message === 'Choose a valid time of day.') {
    return translate('editor.errorTimeOfDay');
  }
  if (message === 'Choose a valid reminder time.') {
    return translate('editor.errorReminderTime');
  }
  if (message === 'Choose a valid daily target.') {
    return translate('editor.errorDailyTarget', { max: MAX_DAILY_TARGET });
  }
  if (message === 'Choose at least one valid day.') {
    return translate('editor.errorSchedule');
  }
  const lengthMatch = /^Use (\d+) characters or fewer\.$/.exec(message);
  if (lengthMatch?.[1]) {
    return translate('editor.errorLength', {
      count: new Intl.NumberFormat(language).format(Number(lengthMatch[1])),
    });
  }
  return translate('today.saveValidation');
}
