import { describe, expect, it, vi } from 'vitest';

import { EiaClient, type EiaClientOptions } from '../src/eia/client.js';
import { EiaError } from '../src/eia/errors.js';
import { fakeEia, KEY } from './fake-eia.mjs';

const query = { seriesId: 'BREPUUS', frequency: 'monthly', limit: 24 } as const;

function client(fetchLike: typeof fetch, options: Partial<EiaClientOptions> = {}) {
  return new EiaClient({ apiKey: KEY, fetch: fetchLike, ...options });
}

async function failure(work: Promise<unknown>): Promise<string> {
  const error: unknown = await work.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(EiaError);
  const { message, cause } = error as EiaError;
  expect(message).not.toContain(KEY);
  expect(cause).toBeUndefined();
  return message;
}

const answer = (body: unknown, status = 200) =>
  client(() => Promise.resolve(Response.json(body, { status })));

const rows = (...data: object[]) =>
  answer({
    response: { data: data.map((row) => ({ period: '2026-06', seriesId: 'BREPUUS', ...row })) },
  });

describe('EiaClient', () => {
  it('returns exactly the requested range in order', async () => {
    const data = await client(fakeEia).getSeries({ ...query, start: '2026-06', end: '2026-09' });
    expect(data).toEqual({
      id: 'BREPUUS',
      name: 'Brent Spot Average',
      unit: 'dollars per barrel',
      observations: [
        { period: '2026-06', value: 85.4 },
        { period: '2026-07', value: 83.76 },
        { period: '2026-08', value: 91.08 },
        { period: '2026-09', value: 114.16 },
      ],
      truncated: false,
    });
  });

  it('keeps the most recent periods and says that it cut the rest', async () => {
    const data = await client(fakeEia).getSeries({ ...query, limit: 2 });
    expect(data.observations.map(({ period }) => period)).toEqual(['2026-12', '2027-01']);
    expect(data.truncated).toBe(true);
    const ranged = await client(fakeEia).getSeries({
      ...query,
      start: '2026-06',
      end: '2026-09',
      limit: 3,
    });
    expect(ranged.observations).toHaveLength(3);
    expect(ranged.truncated).toBe(true);
  });

  it('reads missing values as null and never as zero', async () => {
    for (const value of [null, '', ' ', 'NA', undefined]) {
      const data = await rows({ value, unit: 'x' }).getSeries(query);
      expect(data.observations).toEqual([{ period: '2026-06', value: null }]);
    }
    expect((await rows({ value: 0 }).getSeries(query)).observations[0]?.value).toBe(0);
  });

  it('accepts either unit field and falls back to the id as name', async () => {
    const data = await rows({ value: '1', 'value-units': 'barrels' }).getSeries(query);
    expect(data).toMatchObject({ unit: 'barrels', name: 'BREPUUS' });
  });

  it('downloads the catalog once per hour', async () => {
    let time = 0;
    const spy = vi.fn(fakeEia);
    const eia = client(spy, { now: () => time });
    await eia.listSeries();
    await eia.listSeries();
    expect(spy).toHaveBeenCalledTimes(1);
    time = 3_600_000;
    await eia.listSeries();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('explains unknown series, reversed ranges and bad periods', async () => {
    const eia = client(fakeEia);
    expect(await failure(eia.getSeries({ ...query, seriesId: 'NOPE' }))).toContain('search_series');
    expect(await failure(eia.getSeries({ ...query, start: '2030-01', end: '2030-01' }))).toContain(
      'from 2030-01 to 2030-01',
    );
    expect(await failure(eia.getSeries({ ...query, start: '2026-09', end: '2026-06' }))).toContain(
      'after',
    );
    expect(await failure(eia.getSeries({ ...query, start: 'June' }))).toContain('2026-09');
  });

  it.each([undefined, '', '  '])('does not call the API without a key (%j)', async (apiKey) => {
    const spy = vi.fn(fakeEia);
    expect(await failure(client(spy, { apiKey }).listSeries())).toContain('EIA_API_KEY');
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'HTTP 400'],
    [403, 'rejected the key'],
    [429, 'limit'],
    [503, 'not available'],
  ])('explains HTTP %i without repeating the answer', async (status, expected) => {
    const message = await failure(answer({ error: `leak ${KEY}` }, status).listSeries());
    expect(message).toContain(expected);
  });

  it('hides the address, which has the key, when the connection fails', async () => {
    const eia = client((url) =>
      Promise.reject(new TypeError(`failed ${url instanceof URL ? url.href : ''}`)),
    );
    expect(await failure(eia.listSeries())).toBe('Could not connect to the EIA API.');
  });

  it('stops waiting for a silent server', async () => {
    const silent: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason as Error);
        });
      });
    expect(await failure(client(silent, { timeoutMs: 20 }).listSeries())).toContain('in time');
  });

  it('rejects answers that are not in the documented format', async () => {
    expect(await failure(answer({ response: {} }).listSeries())).toContain('unexpected format');
    const html = client(() => Promise.resolve(new Response('<html>')));
    expect(await failure(html.listSeries())).toContain('unexpected format');
  });
});
