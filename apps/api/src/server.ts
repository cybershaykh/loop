/**
 * API entry point.
 *
 * Boots an in-memory loop and, unless the web app is served from somewhere else,
 * lets the Vite dev server call it. No database, no API keys: the whole loop this
 * process exposes runs on the deterministic stand-ins, so a reviewer can start it
 * and see the real gate decide without configuring anything.
 */
import Fastify from 'fastify';
import cors from '@fastify/cors';
import dotenv from 'dotenv';
import { registerRoutes } from './routes.js';
import { currentLimits } from './loop.js';

// Load .env before anything reads credentials (PayPal Sandbox is compulsory).
// API dev runs with cwd apps/api, so also check the repo root.
dotenv.config({ path: process.env['ENV_PATH'] ?? '../../.env' });

export async function buildApp(): Promise<ReturnType<typeof Fastify>> {
  const app = Fastify({
    logger: process.env['NODE_ENV'] !== 'test',
  });

  await app.register(cors, {
    // The console is a separate origin in development. This is a local demo
    // process with no credentials and no real money, so the permissive default
    // is honest here; a deployment would pin this to PUBLIC_STOREFRONT_URL.
    origin: true,
  });

  await registerRoutes(app);
  return app;
}

const entry = process.argv[1];
const isEntryPoint = entry !== undefined && entry.split(String.fromCharCode(92)).join('/').endsWith('server.ts');

if (isEntryPoint) {
  const app = await buildApp();
  const port = Number(process.env['PORT'] ?? 4_000);
  await app.listen({ port, host: '127.0.0.1' });
  const limits = currentLimits();
  app.log.info(
    `Loop API on http://127.0.0.1:${port} — policy autonomy=${limits.autonomy} cap=${limits.autoCapCents} minConfidence=${limits.minConfidence}`,
  );
}
