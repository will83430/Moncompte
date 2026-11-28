import { describe, it, expect } from 'vitest';
import { localIsoDate, localMonthKey } from '../../src/core/dates';

describe('dates locales', () => {
  it('formate une date locale en YYYY-MM-DD', () => {
    expect(localIsoDate(new Date(2026, 10, 5, 12, 0))).toBe('2026-11-05');
  });

  it('formate un mois local en YYYY-MM', () => {
    expect(localMonthKey(new Date(2026, 0, 15))).toBe('2026-01');
  });

  it('00:30 le 1er du mois reste le 1er (pas la veille en UTC)', () => {
    const d = new Date(2026, 11, 1, 0, 30); // 1er décembre 2026, 00:30 heure locale
    expect(localIsoDate(d)).toBe('2026-12-01');
    expect(localMonthKey(d)).toBe('2026-12');
  });

  it('23:59 le 31 décembre reste le 31', () => {
    const d = new Date(2026, 11, 31, 23, 59);
    expect(localIsoDate(d)).toBe('2026-12-31');
    expect(localMonthKey(d)).toBe('2026-12');
  });
});
