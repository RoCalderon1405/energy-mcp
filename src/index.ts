#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { serveStdio } from '@modelcontextprotocol/server/stdio';

import { EiaClient } from './eia/client.js';
import { createServer } from './server.js';

// Assistants start this file from any folder, so find .env next to the project.
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const eia = new EiaClient({ apiKey: process.env['EIA_API_KEY'] });
serveStdio(() => createServer({ eia, now: () => new Date() }));

// stdout carries the protocol; only stderr is free for messages.
console.error('energy-mcp is running on stdio');
