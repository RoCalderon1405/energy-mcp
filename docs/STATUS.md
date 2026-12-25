# Status

Last updated: 2026-12-24.

## Works

- Three tools over stdio, tested with a real MCP client against prepared data.

## Not tested

- The real EIA API: it needs the owner's key. Run `npm run live` and compare one figure with <https://www.eia.gov/steo/>. The name of the unit field in STEO answers is not documented, so check that the unit appears.
- CI on GitHub: the repository has not been published.

## Next step

1. The owner creates a free key and saves it in `.env`. Run `npm run live`.
2. Later: `ask_reports`, a tool that calls the `/chat` endpoint of the RAG-system project, so an assistant can combine figures with explanations. Start it when that endpoint exists.

## Out of scope for 0.1

Web interface, deployment and more tools.
