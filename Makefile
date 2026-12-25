.PHONY: setup dev lint test build coverage check live

setup:
	npm ci

# Opens the MCP Inspector, a web page to try the tools by hand.
dev: build
	npx @modelcontextprotocol/inspector node dist/index.js

lint:
	npm run typecheck
	npm run lint

test:
	npm test

build:
	npm run build

coverage:
	npm run coverage

# Run before every commit. It needs neither a key nor the internet.
check: lint test

# Calls the real EIA API. Needs EIA_API_KEY in .env.
live:
	npm run live
