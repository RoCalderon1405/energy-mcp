import { EiaError } from './errors.js';

export const FREQUENCIES = ['monthly', 'quarterly', 'annual'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

const PER_YEAR: Record<Frequency, number> = { monthly: 12, quarterly: 4, annual: 1 };
const FORMATS: Record<Frequency, { pattern: RegExp; example: string }> = {
  monthly: { pattern: /^(\d{4})-(0[1-9]|1[0-2])$/, example: '2026-09' },
  quarterly: { pattern: /^(\d{4})-Q([1-4])$/, example: '2026-Q3' },
  annual: { pattern: /^(\d{4})$/, example: '2026' },
};

/** Position of a period on a continuous line, so periods can be compared and shifted. */
export function periodIndex(period: string, frequency: Frequency): number {
  const { pattern, example } = FORMATS[frequency];
  const match = pattern.exec(period);
  if (!match) {
    throw new EiaError(`"${period}" is not a valid ${frequency} period. Use the form ${example}.`);
  }
  return Number(match[1]) * PER_YEAR[frequency] + Number(match[2] ?? 1) - 1;
}

export function shiftPeriod(period: string, frequency: Frequency, steps: number): string {
  const size = PER_YEAR[frequency];
  const index = periodIndex(period, frequency) + steps;
  const year = String(Math.floor(index / size)).padStart(4, '0');
  const part = (index % size) + 1;
  if (frequency === 'annual') return year;
  return frequency === 'quarterly'
    ? `${year}-Q${part}`
    : `${year}-${String(part).padStart(2, '0')}`;
}

/** Days since the period ended; negative while it has not ended. */
export function daysSinceEnd(period: string, frequency: Frequency, now: Date): number {
  const monthsPerPeriod = 12 / PER_YEAR[frequency];
  const end = Date.UTC(2000, (periodIndex(period, frequency) + 1) * monthsPerPeriod - 2000 * 12);
  return (now.getTime() - end) / 86_400_000;
}
