import type { CallToolResult } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

import type { EiaClient } from '../eia/client.js';
import { EiaError } from '../eia/errors.js';
import { FREQUENCIES, daysSinceEnd, type Frequency } from '../eia/periods.js';

export interface ToolContext {
  eia: EiaClient;
  now: () => Date;
}

export const READ_ONLY = { readOnlyHint: true, openWorldHint: true } as const;

export const seriesIdInput = z
  .string()
  .regex(/^[A-Za-z0-9_]{2,40}$/)
  .describe('Series id from search_series, such as BREPUUS (Brent spot price)');

export const frequencyInput = z.enum(FREQUENCIES).default('monthly');

export const PERIOD_HELP = 'monthly 2026-09, quarterly 2026-Q3, annual 2026';

export const sourceOutput = z.object({
  name: z.string(),
  url: z.string(),
  retrieved_at: z.string(),
});

export function source(now: Date): z.infer<typeof sourceOutput> {
  return {
    name: 'U.S. Energy Information Administration, Short-Term Energy Outlook',
    url: 'https://www.eia.gov/steo/',
    retrieved_at: now.toISOString(),
  };
}

export const statusOutput = z.enum(['forecast', 'forecast_or_estimate', 'reported_or_estimated']);
type Status = z.infer<typeof statusOutput>;

/** STEO comes out once a month, so a period can end before its figure stops being a forecast. */
const RECENT_DAYS = 45;

/** The API does not mark forecasts, so the label depends on when the period ended. */
export function periodStatus(period: string, frequency: Frequency, now: Date): Status {
  const days = daysSinceEnd(period, frequency, now);
  if (days < 0) return 'forecast';
  return days < RECENT_DAYS ? 'forecast_or_estimate' : 'reported_or_estimated';
}

const LABELS: Record<Status, string> = {
  forecast: ' (forecast)',
  forecast_or_estimate: ' (may still be a forecast or estimate)',
  reported_or_estimated: '',
};

export function describePoint(point: {
  period: string;
  value: number | null;
  status: Status;
}): string {
  return `${point.period}: ${point.value ?? 'not published'}${LABELS[point.status]}`;
}

/** Known problems become a message the model can act on; anything else stays generic. */
export async function guarded(work: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await work();
  } catch (error) {
    const text = error instanceof EiaError ? error.message : 'Unexpected error in energy-mcp.';
    return { content: [{ type: 'text', text }], isError: true };
  }
}
