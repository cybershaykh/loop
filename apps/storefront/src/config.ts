/**
 * Build-time deployment wiring.
 *
 * In development, `VITE_API_URL` is unset and every app calls same-origin
 * `/api/*`, which the Vite dev server proxies to the API on port 4000. When
 * deployed (see docs/deploy-render.md) the API is its own origin, so the build
 * bakes in its public URL — `https://loop-api.onrender.com`, or just
 * `loop-api.onrender.com` pasted from the Render dashboard.
 */

/** Absolute API origin, or '/api' for the same-origin dev proxy. */
export const API_BASE: string = normalizeApiBase(import.meta.env['VITE_API_URL']);

/** The merchant console is a separate deployment in production. */
export const CONSOLE_URL: string =
  import.meta.env['VITE_CONSOLE_URL'] || 'http://localhost:5173';

function normalizeApiBase(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (trimmed === '') return '/api';
  const withoutTrailingSlash = trimmed.replace(/\/+$/, '');
  return /^https?:\/\//i.test(withoutTrailingSlash)
    ? withoutTrailingSlash
    : `https://${withoutTrailingSlash}`;
}
