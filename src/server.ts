import { McpServer } from '@modelcontextprotocol/server';

import { registerComparePeriods } from './tools/compare-periods.js';
import { registerGetSeries } from './tools/get-series.js';
import { registerSearchSeries } from './tools/search-series.js';
import type { ToolContext } from './tools/shared.js';

export function createServer(context: ToolContext): McpServer {
  const server = new McpServer({ name: 'energy-mcp', version: '0.1.0' });
  registerSearchSeries(server, context);
  registerGetSeries(server, context);
  registerComparePeriods(server, context);
  return server;
}
