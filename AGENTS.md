# energy-mcp

MCP server (stdio) that gives AI assistants official figures from the U.S. EIA Short-Term Energy Outlook (STEO). Three read-only tools: `search_series`, `get_series`, `compare_periods`.

## Structure

- `src/index.ts`: starts the process and reads `.env`.
- `src/server.ts`: registers the tools.
- `src/tools/`: one file per tool; `shared.ts` holds inputs, source and error handling.
- `src/eia/`: EIA client, periods and errors. It knows nothing about MCP.
- `test/`: `fake-eia.mjs` answers like the EIA API from `fixtures/steo.json`.

## Rules

- Every figure goes with its unit, period and source. A missing value is `null`, never zero.
- Arithmetic is done in code, never left to the model.
- The API does not mark forecasts. A period that has not ended is `forecast`; one that ended less than 45 days ago is `forecast_or_estimate`.
- The API key travels in the URL: never log or return a URL, a raw upstream error or an upstream body. Problems for the assistant are `EiaError` with fixed text.
- stdout belongs to the protocol. Use `console.error` for messages.
- Tests need neither a key nor the internet. The fixtures are not API recordings; do not describe them as such.
- Do not read `.env`. Commit, push and publish only when the owner asks.

## Checks

`npm run check` (types, lint, build and tests). `npm run live` calls the real API and needs a key.
