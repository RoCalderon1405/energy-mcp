// Answers like the EIA API from fixtures. Also loaded with `node --import` in the stdio test.
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/steo.json', import.meta.url), 'utf8'));

export const KEY = 'test-key-never-shown';

export async function fakeEia(input) {
  const url = new URL(input);
  if (url.searchParams.get('api_key') !== KEY) {
    return Response.json({ error: { code: 'API_KEY_INVALID' } }, { status: 403 });
  }
  if (url.pathname === '/v2/steo/facet/seriesId') {
    return Response.json({
      response: { totalFacets: String(fixture.facets.length), facets: fixture.facets },
    });
  }
  if (url.pathname !== '/v2/steo/data') return Response.json({ code: 404 }, { status: 404 });
  const id = url.searchParams.get('facets[seriesId][]');
  const start = url.searchParams.get('start') ?? '';
  const end = url.searchParams.get('end') ?? '9999';
  const name = fixture.facets.find((facet) => facet.id === id)?.name;
  const rows = Object.entries(fixture.monthly[id] ?? {})
    .filter(([period]) => period >= start && period <= end)
    .reverse()
    .map(([period, value]) => ({
      period,
      seriesId: id,
      seriesDescription: name,
      value,
      unit: fixture.unit,
    }));
  return Response.json({
    response: {
      total: String(rows.length),
      dateFormat: 'YYYY-MM',
      frequency: 'monthly',
      data: rows.slice(0, Number(url.searchParams.get('length'))),
    },
    apiVersion: '2.1.12',
  });
}

if (process.env.ENERGY_MCP_FAKE === '1') globalThis.fetch = fakeEia;
