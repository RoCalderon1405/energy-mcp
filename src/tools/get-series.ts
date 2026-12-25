import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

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
  start: z.string().optional().describe(`First period, included: ${PERIOD_HELP}`),
  end: z.string().optional().describe(`Last period, included: ${PERIOD_HELP}`),
  limit: z.number().int().min(1).max(240).default(24).describe('Most recent periods to return'),
});

const outputSchema = z.object({
  series_id: z.string(),
  name: z.string(),
  unit: z.string(),
  frequency: z.string(),
  observations: z.array(
    z.object({ period: z.string(), value: z.number().nullable(), status: statusOutput }),
  ),
  truncated: z.boolean(),
  source: sourceOutput,
});

export function registerGetSeries(server: McpServer, { eia, now }: ToolContext): void {
  server.registerTool(
    'get_series',
    {
      title: 'Get energy values',
      description:
        'Official values of one series by period, with unit and source. Includes EIA forecasts: a period that has not ended is marked "forecast", and one that ended recently "forecast_or_estimate". Without a range it returns the most recent periods available, which usually end in forecasts.',
      inputSchema,
      outputSchema,
      annotations: READ_ONLY,
    },
    ({ series_id, frequency, start, end, limit }) =>
      guarded(async () => {
        const data = await eia.getSeries({ seriesId: series_id, frequency, start, end, limit });
        const today = now();
        const output = {
          series_id: data.id,
          name: data.name,
          unit: data.unit,
          frequency,
          observations: data.observations.map((item) => ({
            ...item,
            status: periodStatus(item.period, frequency, today),
          })),
          truncated: data.truncated,
          source: source(today),
        };
        const text = [
          `${data.name} (${data.id}), ${data.unit}, ${frequency}:`,
          ...output.observations.map(describePoint),
          ...(data.truncated ? ['Earlier periods were left out; raise limit or set a range.'] : []),
          `Source: ${output.source.name}, ${output.source.url}, retrieved ${output.source.retrieved_at}`,
        ].join('\n');
        return { content: [{ type: 'text', text }], structuredContent: output };
      }),
  );
}
