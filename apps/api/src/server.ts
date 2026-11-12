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

  const origins = allowedOrigins();
  await app.register(cors, {
    // Deployed, the storefront and the console are separate origins from the
    // API, so the allowlist is explicit (CORS_ORIGINS in render.yaml). Locally
    // the apps call through the Vite dev-server proxy, and reflecting the
    // caller keeps a direct local call working. Either way this API holds no
    // cookies and no credentials.
    origin: origins.length > 0 ? origins : true,
  });

  await registerRoutes(app);
  return app;
}

const entry = process.argv[1];
const isEntryPoint =
  entry !== undefined && entry.split(String.fromCharCode(92)).join('/').endsWith('server.ts');

if (isEntryPoint) {
  const app = await buildApp();
  const port = Number(process.env['PORT'] ?? 4_000);
  // Render routes public traffic to the instance, so the process has to accept
  // connections on its interface instead of loopback.
  const host = process.env['HOST'] ?? '0.0.0.0';
  await app.listen({ port, host });
  const limits = currentLimits();
  app.log.info(
    `Loop API on http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port} — policy autonomy=${limits.autonomy} cap=${limits.autoCapCents} minConfidence=${limits.minConfidence}`,
  );
}

/** Origins the browser apps are served from, comma-separated in CORS_ORIGINS. */
function allowedOrigins(): string[] {
  return (process.env['CORS_ORIGINS'] ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
}
