import { describe, expect, it } from 'vitest';

import { periodIndex, shiftPeriod, type Frequency } from '../src/eia/periods.js';
import { periodStatus } from '../src/tools/shared.js';

describe('periods', () => {
  it.each<[string, Frequency, number, string]>([
    ['2026-01', 'monthly', -1, '2025-12'],
    ['2026-12', 'monthly', 1, '2027-01'],
    ['2026-Q1', 'quarterly', -1, '2025-Q4'],
    ['2026-Q4', 'quarterly', 1, '2027-Q1'],
    ['2026', 'annual', 1, '2027'],
  ])('shifts %s (%s) by %i', (period, frequency, steps, expected) => {
    expect(shiftPeriod(period, frequency, steps)).toBe(expected);
  });

  it.each<[string, Frequency]>([
    ['2026-13', 'monthly'],
    ['2026-9', 'monthly'],
    ['2026', 'monthly'],
    ['2026-Q5', 'quarterly'],
    ['2026-01', 'annual'],
    ['September 2026', 'monthly'],
  ])('rejects %s as %s and shows the right form', (period, frequency) => {
    expect(() => periodIndex(period, frequency)).toThrow(/Use the form/);
  });

  it.each<[string, Frequency, string, string]>([
    ['2026-12', 'monthly', '2026-12-31', 'forecast'],
    ['2026-12', 'monthly', '2027-01-02', 'forecast_or_estimate'],
    ['2026-Q4', 'quarterly', '2027-01-02', 'forecast_or_estimate'],
    ['2026', 'annual', '2027-01-02', 'forecast_or_estimate'],
    ['2026', 'annual', '2026-12-31', 'forecast'],
    ['2026-12', 'monthly', '2027-03-01', 'reported_or_estimated'],
    ['2026-Q3', 'quarterly', '2026-12-24', 'reported_or_estimated'],
  ])('labels %s (%s) on %s as %s', (period, frequency, today, expected) => {
    expect(periodStatus(period, frequency, new Date(today))).toBe(expected);
  });
});
