<div align="center">

# ⚡ Energy MCP

### Official energy data for AI assistants

Ask Claude, or any other MCP client, about energy prices, production and stocks, and get **official figures with their unit, period and source**.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24-5FA04E?logo=nodedotjs&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-stdio-F59E0B)

</div>

---

## Overview

> _"How much did the price of Brent oil change between June and September 2026?"_

A language model may answer from memory, or get the arithmetic wrong. **Energy MCP** gives it three tools that read the [Short-Term Energy Outlook](https://www.eia.gov/steo/) of the U.S. Energy Information Administration (EIA) and do the calculation in code:

```text
Brent Spot Average (BREPUUS), dollars per barrel
2026-06: 85.4
2026-09: 114.16
Change: +28.76 (+33.68%)
Source: U.S. Energy Information Administration, Short-Term Energy Outlook, …
```

```mermaid
flowchart LR
    U[You] --> A[AI assistant]
    A <-->|MCP over stdio| S[energy-mcp]
    S <-->|HTTPS| E[EIA API v2]
```

## Tools

| Tool              | What it does                                                                   |
| ----------------- | ------------------------------------------------------------------------------ |
| `search_series`   | Finds a series by name and returns its id                                      |
| `get_series`      | Returns values by month, quarter or year, with unit, source and forecast label |
| `compare_periods` | Calculates the exact change between two periods, absolute and in percent       |

All of them are read-only.

## Get started

You need Node.js 24 and a [free EIA key](https://www.eia.gov/opendata/register.php).

```bash
npm ci
npm run build
cp .env.example .env   # then write your key in EIA_API_KEY
```

**Claude Code**

```bash
claude mcp add energy -- node /absolute/path/to/energy-mcp/dist/index.js
```

**Claude Desktop** and other clients that use the same format

```json
{
  "mcpServers": {
    "energy": {
      "command": "node",
      "args": ["/absolute/path/to/energy-mcp/dist/index.js"]
    }
  }
}
```

The server finds the `.env` file of the project by itself.

## Design decisions

- **The model does not calculate.** Differences and percentages come from code, rounded to the precision of the data.
- **Forecasts are labelled.** STEO mixes past values and forecasts and its API documentation describes no field that tells them apart. A period that has not ended is marked `forecast`; one that ended less than 45 days ago is `forecast_or_estimate`, because STEO is published once a month; any other is `reported_or_estimated`.
- **Missing is not zero.** A period without a number is returned as `null`, and it cannot be compared.
- **The key stays private.** The EIA only accepts it in the URL, so errors use fixed messages and never include the address or the original answer.

## Reliability

Measured on December 24, 2026 on a Windows 11 laptop.

| What                 | Result                                     | Repeat it          |
| -------------------- | ------------------------------------------ | ------------------ |
| Automated tests      | 47 of 47 passed                            | `npm test`         |
| Coverage             | 96.6% of lines, 92.0% of branches          | `npm run coverage` |
| Real process         | 3 of 3 tools answer an MCP client on stdio | `npm test`         |
| Calls to the EIA API | Not measured yet: it needs a key           | `npm run live`     |

**Limits.** The tests use figures copied from the official December 2026 STEO workbook and arranged in the format that the EIA documents. They are not recordings of the API, so they do not prove that the real service answers the same way. The coverage tool does not see `src/index.ts`, because the test starts it as a separate process.

## Development

With `make`, or with the `npm` command on the right:

| Command         | What it does                             | Without `make`                                           |
| --------------- | ---------------------------------------- | -------------------------------------------------------- |
| `make setup`    | Installs the dependencies                | `npm ci`                                                 |
| `make check`    | Types, lint, build and tests             | `npm run check`                                          |
| `make coverage` | Tests with coverage                      | `npm run coverage`                                       |
| `make dev`      | Opens the MCP Inspector to try the tools | `npx @modelcontextprotocol/inspector node dist/index.js` |
| `make live`     | Calls the real API                       | `npm run live`                                           |

```text
src/
├── index.ts     starts the process
├── server.ts    registers the tools
├── tools/       one file per tool
└── eia/         EIA client, periods and errors
```

## Data source

Data: U.S. Energy Information Administration, Short-Term Energy Outlook. EIA data is in the public domain. This project is independent and is not affiliated with the EIA.
