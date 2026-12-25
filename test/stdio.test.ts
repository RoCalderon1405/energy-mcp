import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { expect, it } from 'vitest';

import { KEY } from './fake-eia.mjs';

it('works as a real process, started like an assistant starts it', async () => {
  const client = new Client({ name: 'test', version: '1' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [
          '--import',
          new URL('./fake-eia.mjs', import.meta.url).href,
          fileURLToPath(new URL('../dist/index.js', import.meta.url)),
        ],
        env: { ENERGY_MCP_FAKE: '1', EIA_API_KEY: KEY },
      }),
    );
    expect((await client.listTools()).tools).toHaveLength(3);
    const calls = await Promise.all([
      client.callTool({ name: 'search_series', arguments: { query: 'brent' } }),
      client.callTool({ name: 'get_series', arguments: { series_id: 'BREPUUS' } }),
      client.callTool({
        name: 'compare_periods',
        arguments: { series_id: 'BREPUUS', from: '2026-06', to: '2026-09' },
      }),
    ]);
    expect(calls.map(({ isError }) => isError ?? false)).toEqual([false, false, false]);
    expect(calls[2].structuredContent).toMatchObject({ change: 28.76 });
    expect(JSON.stringify(calls)).not.toContain(KEY);
  } finally {
    await client.close();
  }
}, 20_000);
