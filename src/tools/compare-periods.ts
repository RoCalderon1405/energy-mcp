import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

import { EiaError } from '../eia/errors.js';
import type { Frequency } from '../eia/periods.js';
import {
  describePoint,
  frequencyInput,
  guarded,
  PERIOD_HELP,
  periodStatus,
  READ_ONLY,
  seriesIdInput,
  source,
  sourceOutput,
  statusOutput,
  type ToolContext,
} from './shared.js';

const inputSchema = z.object({
  series_id: seriesIdInput,
  frequency: frequencyInput,
  from: z.string().describe(`Starting period: ${PERIOD_HELP}`),
  to: z.string().describe(`Period to compare with it: ${PERIOD_HELP}`),
});

const pointOutput = z.object({ period: z.string(), value: z.number(), status: statusOutput });

const outputSchema = z.object({
  series_id: z.string(),
  name: z.string(),
  unit: z.string(),
  from: pointOutput,
  to: pointOutput,
  change: z.number(),
  percent_change: z.number().nullable(),
  source: sourceOutput,
});

function decimals(value: number): number {
  const [digits = '', exponent = '0'] = String(value).split('e');
  return Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(exponent));
}

/** Rounded to the precision of the inputs, so 114.16 - 85.4 is 28.76 and not 28.759999. */
export function difference(from: number, to: number): number {
  return Number((to - from).toFixed(Math.min(100, Math.max(decimals(from), decimals(to)))));
}

/** A percentage of zero or of a negative amount has no useful meaning. */
export function percentChange(from: number, to: number): number | null {
  return from > 0 ? Number((((to - from) / from) * 100).toFixed(2)) : null;
}

const signed = (value: number) => (value > 0 ? `+${value}` : String(value));

export function registerComparePeriods(server: McpServer, { eia, now }: ToolContext): void {
  server.registerTool(
    'compare_periods',
    {
      title: 'Compare two periods',
      description:
        'Exact change of one series between two periods, absolute and in percent, calculated in code. Use it instead of doing the arithmetic yourself.',
      inputSchema,
      outputSchema,
      annotations: READ_ONLY,
    },
    ({ series_id, frequency, from, to }) =>
      guarded(async () => {
        const today = now();
        const load = async (period: string, unit: Frequency) => {
          const data = await eia.getSeries({
            seriesId: series_id,
            frequency: unit,
            start: period,
            end: period,
            limit: 1,
          });
          const value = data.observations[0]?.value ?? null;
          if (value === null) throw new EiaError(`The EIA has no value for ${period}.`);
          return { data, point: { period, value, status: periodStatus(period, unit, today) } };
        };
        const [first, second] = await Promise.all([load(from, frequency), load(to, frequency)]);
        const { name, unit } = second.data;
        if (first.data.unit !== unit) {
          throw new EiaError('The two periods use different units and cannot be compared.');
        }
        const change = difference(first.point.value, second.point.value);
        const percent = percentChange(first.point.value, second.point.value);
        const output = {
          series_id,
          name,
          unit,
          from: first.point,
          to: second.point,
          change,
          percent_change: percent,
          source: source(today),
        };
        const text = [
          `${name} (${series_id}), ${unit}`,
          describePoint(first.point),
          describePoint(second.point),
          `Change: ${signed(change)}${percent === null ? ' (no percentage: the starting value is not above zero)' : ` (${signed(percent)}%)`}`,
          `Source: ${output.source.name}, ${output.source.url}, retrieved ${output.source.retrieved_at}`,
        ].join('\n');
        return { content: [{ type: 'text', text }], structuredContent: output };
      }),
  );
}
