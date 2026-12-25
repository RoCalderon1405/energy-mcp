// Calls the three tools against the real EIA API through a real MCP client. Needs EIA_API_KEY.
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';

const client = new Client({ name: 'energy-mcp-live', version: '0.1.0' });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/index.js', import.meta.url))],
    env: process.env.EIA_API_KEY ? { EIA_API_KEY: process.env.EIA_API_KEY } : {},
  }),
);
const calls = [
  ['search_series', { query: 'brent' }],
  ['get_series', { series_id: 'BREPUUS', start: '2026-06', end: '2026-09' }],
  ['compare_periods', { series_id: 'BREPUUS', from: '2026-06', to: '2026-09' }],
];
try {
  for (const [name, args] of calls) {
    const result = await client.callTool({ name, arguments: args });
    console.log(`\n${name}${result.isError ? ' FAILED' : ''}\n${result.content[0]?.text}`);
    if (result.isError) process.exitCode = 1;
  }
} finally {
  await client.close();
}
