import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

import type { Series } from '../eia/client.js';
import { guarded, READ_ONLY, type ToolContext } from './shared.js';

const inputSchema = z.object({
  query: z.string().trim().min(2).max(100).describe('Words in the series name or id, in English'),
  limit: z.number().int().min(1).max(50).default(10),
});

const outputSchema = z.object({
  total_matches: z.number(),
  series: z.array(z.object({ id: z.string(), name: z.string() })),
});

/** Every word must appear. An exact id goes first, then the shortest (most general) names. */
export function findSeries(series: Series[], query: string): Series[] {
  const words = query.toLowerCase().split(/\s+/);
  const exact = (item: Series) => Number(item.id.toLowerCase() === query.toLowerCase());
  return series
    .filter((item) => {
      const text = `${item.id} ${item.name}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort(
      (a, b) =>
        exact(b) - exact(a) || a.name.length - b.name.length || a.id.localeCompare(b.id, 'en'),
    );
}

export function registerSearchSeries(server: McpServer, { eia }: ToolContext): void {
  server.registerTool(
    'search_series',
    {
      title: 'Search energy series',
      description:
        'Find series of the U.S. EIA Short-Term Energy Outlook by name: prices, production, consumption and stocks. Returns the ids that the other tools need.',
      inputSchema,
      outputSchema,
      annotations: READ_ONLY,
    },
    ({ query, limit }) =>
      guarded(async () => {
        const matches = findSeries(await eia.listSeries(), query);
        const series = matches.slice(0, limit);
        const text = series.length
          ? [
              `${matches.length} matches, showing ${series.length}:`,
              ...series.map(({ id, name }) => `${id}: ${name}`),
            ].join('\n')
          : `No series match "${query}". Try fewer or more general English words.`;
        return {
          content: [{ type: 'text', text }],
          structuredContent: { total_matches: matches.length, series },
        };
      }),
  );
}
