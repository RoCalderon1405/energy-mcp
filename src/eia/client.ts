import * as z from 'zod/v4';

import { EiaError } from './errors.js';
import { periodIndex, shiftPeriod, type Frequency } from './periods.js';

const BASE_URL = 'https://api.eia.gov/v2/steo';
const CATALOG_TTL_MS = 60 * 60 * 1000;
/** The API returns at most this many rows per request. */
const MAX_ROWS = 5000;

const catalogSchema = z.object({
  response: z.object({
    facets: z.array(z.object({ id: z.string(), name: z.string().nullish() })),
  }),
});

const dataSchema = z.object({
  response: z.object({
    data: z.array(
      z.object({
        period: z.string(),
        seriesId: z.string(),
        seriesDescription: z.string().nullish(),
        // Numbers arrive as text since API version 2.1.6.
        value: z.union([z.string(), z.number()]).nullish(),
        unit: z.string().nullish(),
        'value-units': z.string().nullish(),
      }),
    ),
  }),
});

export interface Series {
  id: string;
  name: string;
}

export interface Observation {
  period: string;
  /** `null` when the EIA publishes the period without a number. */
  value: number | null;
}

export interface SeriesData extends Series {
  unit: string;
  observations: Observation[];
  /** True when more periods matched than `limit`; the most recent ones are kept. */
  truncated: boolean;
}

export interface DataQuery {
  seriesId: string;
  frequency: Frequency;
  start?: string | undefined;
  end?: string | undefined;
  limit: number;
}

export interface EiaClientOptions {
  apiKey: string | undefined;
  fetch?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
}

/** Read-only client for the Short-Term Energy Outlook (STEO) routes of the EIA API v2. */
export class EiaClient {
  readonly #apiKey: string | undefined;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;
  readonly #now: () => number;
  #catalog: { series: Series[]; expiresAt: number } | undefined;

  constructor(options: EiaClientOptions) {
    this.#apiKey = options.apiKey?.trim();
    this.#fetch = options.fetch ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? 15_000;
    this.#now = options.now ?? Date.now;
  }

  async listSeries(): Promise<Series[]> {
    if (this.#catalog && this.#catalog.expiresAt > this.#now()) return this.#catalog.series;
    const { response } = await this.#get('/facet/seriesId', [], catalogSchema);
    const series = response.facets.map(({ id, name }) => ({ id, name: name ?? id }));
    this.#catalog = { series, expiresAt: this.#now() + CATALOG_TTL_MS };
    return series;
  }

  async getSeries(query: DataQuery): Promise<SeriesData> {
    const { seriesId, frequency, start, end, limit } = query;
    const from = start === undefined ? -Infinity : periodIndex(start, frequency);
    const to = end === undefined ? Infinity : periodIndex(end, frequency);
    if (from > to) throw new EiaError('The start period is after the end period.');

    const params: [string, string][] = [
      ['frequency', frequency],
      ['data[0]', 'value'],
      ['facets[seriesId][]', seriesId],
      ['sort[0][column]', 'period'],
      ['sort[0][direction]', 'desc'],
      // One row on each side for the wider range below, and one to detect a cut.
      ['length', String(Math.min(limit + 3, MAX_ROWS))],
    ];
    // The EIA guide describes the limits of a range ambiguously, so ask for one period more
    // on each side and keep the exact range here.
    if (start !== undefined) params.push(['start', shiftPeriod(start, frequency, -1)]);
    if (end !== undefined) params.push(['end', shiftPeriod(end, frequency, 1)]);

    const { response } = await this.#get('/data', params, dataSchema);
    const rows = response.data
      .filter((row) => row.seriesId === seriesId)
      .map((row) => ({ row, index: periodIndex(row.period, frequency) }))
      .filter(({ index }) => index >= from && index <= to)
      .sort((a, b) => b.index - a.index);
    const newest = rows[0]?.row;
    if (!newest) {
      throw new EiaError(
        `No ${frequency} data for series "${seriesId}" from ${start ?? 'the first period'} to ${end ?? 'the last period'}. Check the period, or the id with search_series.`,
      );
    }
    return {
      id: seriesId,
      name: newest.seriesDescription ?? seriesId,
      unit: newest.unit ?? newest['value-units'] ?? 'unit not reported',
      observations: rows
        .slice(0, limit)
        .reverse()
        .map(({ row }) => ({ period: row.period, value: parseValue(row.value) })),
      truncated: rows.length > limit,
    };
  }

  async #get<T>(path: string, params: [string, string][], schema: z.ZodType<T>): Promise<T> {
    if (!this.#apiKey) {
      throw new EiaError(
        'EIA_API_KEY is not set. Get a free key at https://www.eia.gov/opendata/register.php and add it to the .env file or to the MCP server settings.',
      );
    }
    const url = new URL(BASE_URL + path);
    for (const [name, value] of params) url.searchParams.append(name, value);
    // The EIA accepts the key only in the URL.
    url.searchParams.set('api_key', this.#apiKey);

    let status: number;
    let body: string;
    try {
      const response = await this.#fetch(url, {
        headers: { accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
      status = response.status;
      body = await response.text();
    } catch (error) {
      throw new EiaError(
        error instanceof Error && error.name === 'TimeoutError'
          ? 'The EIA API did not answer in time. Try again later.'
          : 'Could not connect to the EIA API.',
      );
    }
    if (status !== 200) throw new EiaError(describeStatus(status));
    try {
      return schema.parse(JSON.parse(body));
    } catch {
      throw new EiaError('The EIA API sent an answer in an unexpected format.');
    }
  }
}

function parseValue(value: string | number | null | undefined): number | null {
  // Number('') and Number(' ') are 0, and a missing value must never become zero.
  const number = typeof value === 'string' && value.trim() === '' ? NaN : Number(value ?? NaN);
  return Number.isFinite(number) ? number : null;
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) return 'The EIA API rejected the key in EIA_API_KEY.';
  if (status === 429) return 'The EIA API request limit was reached. Wait before trying again.';
  if (status >= 500) return 'The EIA API is not available now. Try again later.';
  return `The EIA API rejected the request (HTTP ${status}).`;
}
