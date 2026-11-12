/**
 * Build-time deployment wiring.
 *
 * The console talks to the API over HTTP, not by importing it: the point of
 * this app is to drive the same routes a reviewer can curl. In development
 * `VITE_API_URL` is unset, so requests stay same-origin under `/api` and the
 * Vite dev server proxies them to the API on port 4000. When deployed the API
 * is its own origin, so the build bakes in its public URL (see
 * docs/deploy-render.md).
 */

/** Absolute API origin, or '/api' for the same-origin dev proxy. */
export const API_BASE: string = normalizeApiBase(import.meta.env['VITE_API_URL']);

/** The storefront is a separate deployment in production. */
export const STOREFRONT_URL: string =
  import.meta.env['VITE_STOREFRONT_URL'] || 'http://localhost:5174';

function normalizeApiBase(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (trimmed === '') return '/api';
  const withoutTrailingSlash = trimmed.replace(/\/+$/, '');
  return /^https?:\/\//i.test(withoutTrailingSlash)
    ? withoutTrailingSlash
    : `https://${withoutTrailingSlash}`;
}
