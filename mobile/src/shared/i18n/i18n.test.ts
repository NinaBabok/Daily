import { describe, expect, it } from '@jest/globals';

import i18n, { languageForPreference } from './i18n';
import { detectAppLanguage } from './languages';
import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import hr from './locales/hr.json';
import italian from './locales/it.json';
import { formatDateOnly } from '@/src/features/habits/ui/DateSelectorStrip';
import type { DateOnly } from '@/src/features/habits/domain/types';

describe('app language handling', () => {
  it('keeps the same translatable UI key coverage in every supported locale', () => {
    const catalogs = [en, hr, fr, es, italian];
    const expected = localizedKeys(en);
    for (const catalog of catalogs.slice(1)) {
      expect(localizedKeys(catalog)).toEqual(expected);
    }
  });

  it('detects supported language tags and falls back to English', () => {
    expect(detectAppLanguage('hr-HR')).toBe('hr');
    expect(detectAppLanguage('fr_CA')).toBe('fr');
    expect(detectAppLanguage('es-419')).toBe('es');
    expect(detectAppLanguage('it')).toBe('it');
    expect(detectAppLanguage('de-DE')).toBe('en');
    expect(detectAppLanguage(undefined)).toBe('en');
  });

  it('uses the saved language in preference to the device locale and resolves System from the device', () => {
    expect(languageForPreference('fr', 'hr-HR')).toBe('fr');
    expect(languageForPreference(null, 'hr-HR')).toBe('hr');
    expect(languageForPreference(null, 'ja-JP')).toBe('en');
  });

  it('uses Croatian one, few, and other plural forms', () => {
    expect(i18n.t('details.days', { lng: 'hr', count: 1, formattedCount: '1' })).toBe('1 dan');
    expect(i18n.t('details.days', { lng: 'hr', count: 2, formattedCount: '2' })).toBe('2 dana');
    expect(i18n.t('details.days', { lng: 'hr', count: 5, formattedCount: '5' })).toBe('5 dana');
    expect(i18n.t('today.completedCount', { lng: 'hr', count: 1, total: '1', completed: '0' })).toBe(
      'Dovršeno: 0 od 1 navika',
    );
    expect(i18n.t('today.completedCount', { lng: 'hr', count: 2, total: '2', completed: '1' })).toBe(
      'Dovršeno: 1 od 2 navika',
    );
    expect(i18n.t('today.completedCount', { lng: 'hr', count: 5, total: '5', completed: '2' })).toBe(
      'Dovršeno: 2 od 5 navika',
    );
  });

  it('formats date-only values using the selected language without shifting their calendar day', () => {
    const date = '2025-03-08' as DateOnly;
    const options: Intl.DateTimeFormatOptions = {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    };

    const english = formatDateOnly(date, options, 'en');
    const french = formatDateOnly(date, options, 'fr');

    expect(english).toBe('Saturday, March 8');
    expect(french).toBe('samedi 8 mars');
    expect(formatDateOnly('2025-03-09' as DateOnly, { day: 'numeric' }, 'fr')).toBe('9');
  });
});

type ResourceValue = string | { readonly [key: string]: ResourceValue };

function localizedKeys(resource: Readonly<Record<string, ResourceValue>>, prefix = ''): string[] {
  return Object.entries(resource)
    .flatMap(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === 'string') {
        return [path.replace(/_(one|few|other)$/, '')];
      }
      if (typeof value === 'object') {
        return localizedKeys(value, path);
      }
      return [];
    })
    .filter((key, index, keys) => keys.indexOf(key) === index)
    .sort();
}
