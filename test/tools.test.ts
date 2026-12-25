import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EiaClient } from '../src/eia/client.js';
import { createServer } from '../src/server.js';
import { difference, percentChange } from '../src/tools/compare-periods.js';
import { findSeries } from '../src/tools/search-series.js';
import { fakeEia, KEY } from './fake-eia.mjs';

const NOW = new Date('2026-12-24T12:00:00Z');

let client: Client;
let close: () => Promise<void>;
let upstream: typeof fetch;

beforeEach(async () => {
  upstream = fakeEia;
  const eia = new EiaClient({ apiKey: KEY, fetch: (url, init) => upstream(url, init) });
  const handler = createMcpHandler(() => createServer({ eia, now: () => NOW }));
  client = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode: 'auto' } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    }),
  );
  close = async () => {
    await client.close();
    await handler.close();
  };
});

afterEach(() => close());

async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const block = result.content[0];
  return { ...result, text: block?.type === 'text' ? block.text : '' };
}

describe('tools', () => {
  it('offers three read-only tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual([
      'search_series',
      'get_series',
      'compare_periods',
    ]);
    expect(tools.every(({ annotations }) => annotations?.readOnlyHint)).toBe(true);
  });

  it('finds a series by name', async () => {
    const result = await call('search_series', { query: 'average SPOT brent' });
    expect(result.structuredContent).toEqual({
      total_matches: 1,
      series: [{ id: 'BREPUUS', name: 'Brent Spot Average' }],
    });
    expect((await call('search_series', { query: 'moonlight' })).text).toContain('No series');
  });

  it('gives values with unit, status and source', async () => {
    const result = await call('get_series', {
      series_id: 'BREPUUS',
      start: '2026-11',
      end: '2027-01',
    });
    expect(result.structuredContent).toMatchObject({
      unit: 'dollars per barrel',
      observations: [
        { period: '2026-11', value: 95.66, status: 'forecast_or_estimate' },
        { period: '2026-12', value: 95, status: 'forecast' },
        { period: '2027-01', value: 93, status: 'forecast' },
      ],
      truncated: false,
      source: { retrieved_at: NOW.toISOString() },
    });
    expect(result.text).toContain('2026-12: 95 (forecast)');
    expect(result.text).toContain('https://www.eia.gov/');
  });

  it('says that a value is missing instead of showing zero', async () => {
    const data = [{ period: '2026-06', seriesId: 'BREPUUS', value: null, unit: 'x' }];
    upstream = () => Promise.resolve(Response.json({ response: { data } }));
    const result = await call('get_series', { series_id: 'BREPUUS' });
    expect(result.text).toContain('2026-06: not published');
  });

  it('keeps unit, forecast label and source in a comparison', async () => {
    const args = { series_id: 'BREPUUS', from: '2026-09', to: '2027-01' };
    const result = await call('compare_periods', args);
    expect(result.structuredContent).toMatchObject({
      unit: 'dollars per barrel',
      from: { status: 'reported_or_estimated' },
      to: { status: 'forecast' },
      change: -21.16,
    });
    expect(result.text).toContain('dollars per barrel\n2026-09: 114.16\n2027-01: 93 (forecast)');
    expect(result.text).toContain('Change: -21.16 (-18.54%)');
    expect(result.text).toContain('https://www.eia.gov/');
  });

  it('says when earlier periods were left out', async () => {
    expect((await call('get_series', { series_id: 'BREPUUS', limit: 1 })).text).toContain(
      'left out',
    );
  });

  it('calculates the change between two periods', async () => {
    const result = await call('compare_periods', {
      series_id: 'BREPUUS',
      from: '2026-06',
      to: '2026-09',
    });
    expect(result.structuredContent).toMatchObject({
      from: { value: 85.4 },
      to: { value: 114.16 },
      change: 28.76,
      percent_change: 33.68,
    });
    expect(result.text).toContain('Change: +28.76 (+33.68%)');
  });

  it('refuses to compare a missing value or different units', async () => {
    const respond = (value: string | null, unit: string) =>
      Response.json({
        response: {
          data: ['2026-06', '2026-09'].map((period) => ({
            period,
            seriesId: 'BREPUUS',
            value,
            unit: period === '2026-06' ? 'barrels' : unit,
          })),
        },
      });
    const args = { series_id: 'BREPUUS', from: '2026-06', to: '2026-09' };
    upstream = () => Promise.resolve(respond(null, 'barrels'));
    expect(await call('compare_periods', args)).toMatchObject({ isError: true });
    upstream = () => Promise.resolve(respond('1', 'gallons'));
    expect((await call('compare_periods', args)).text).toContain('different units');
  });

  it('returns problems as readable tool errors', async () => {
    const unknown = await call('get_series', { series_id: 'NOPE' });
    expect(unknown).toMatchObject({ isError: true });
    expect(unknown.text).toContain('search_series');
    const injected = await call('get_series', { series_id: 'X&api_key=other' });
    expect(injected.isError).toBe(true);
    upstream = () => Promise.reject(new Error(`secret ${KEY}`));
    const offline = await call('search_series', { query: 'brent' });
    expect(offline.text).toBe('Could not connect to the EIA API.');
  });
});

describe('calculations', () => {
  it('rounds to the precision of the inputs', () => {
    expect(difference(85.4, 114.16)).toBe(28.76);
    expect(difference(0.1, 0.3)).toBe(0.2);
    expect(difference(1e-7, 3e-7)).toBe(2e-7);
    expect(difference(100, 95)).toBe(-5);
  });

  it('has no percentage without a positive starting value', () => {
    expect(percentChange(100, 95)).toBe(-5);
    expect(percentChange(0, 5)).toBeNull();
    expect(percentChange(-2, 5)).toBeNull();
  });

  it('puts an exact id first', () => {
    const series = [
      { id: 'OTHER', name: 'abc' },
      { id: 'ABC', name: 'a much longer name' },
    ];
    expect(findSeries(series, 'abc').map(({ id }) => id)).toEqual(['ABC', 'OTHER']);
  });
});
