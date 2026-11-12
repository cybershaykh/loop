/**
 * The API client.
 *
 * Thin on purpose: the console should be showing what the API said, not
 * computing its own version of the truth. Anything derived here is presentation
 * only — currency formatting, percent formatting — never a verdict.
 */
import type {
  CatalogEntry,
  LedgerRow,
  Overview,
  ScenarioDetail,
  TamperResult,
  Verification,
} from './types.js';
import { API_BASE } from './config.js';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // The content-type is set only when there is a body for it to describe.
  // Fastify rejects a JSON content-type on an empty body, so sending it on the
  // bodyless POSTs (`/loop/run`, `/loop/scenarios/:id/run`) turns a valid
  // request into a 400. The header belongs to the body, not to the method.
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body !== undefined) headers['content-type'] = 'application/json';

  // Paths are relative to the API origin: '/api' in development (the Vite
  // dev server proxies it), the deployed API's URL in production.
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      body.length > 0 ? `API ${String(response.status)}: ${body.slice(0, 300)}` : `API ${String(response.status)}`,
    );
  }

  return (await response.json()) as T;
}

/**
 * Ledger routes are addressed by scenario id.
 *
 * The paths read `:orderId`, but the API matches them against the run's
 * scenario id, so this is what callers must pass. Named `key` rather than
 * `orderId` here so the console does not repeat the API's slightly misleading
 * parameter name.
 */
export const api = {
  health: () => request<{ ok: boolean }>('/health'),

  /** The console's whole view of a completed run, in one response. */
  overview: () => request<Overview>('/loop'),

  /** Runs all twelve fixtures. This is the only call that mutates server state. */
  runAll: () => request<Overview>('/loop/run', { method: 'POST' }),

  /** The catalogue of fixtures before anything has run. */
  catalog: () => request<{ scenarios: readonly CatalogEntry[] }>('/scenarios/catalog'),

  scenario: (id: string) => request<ScenarioDetail>(`/loop/scenarios/${id}`),

  runScenario: (id: string) =>
    request<ScenarioDetail>(`/loop/scenarios/${id}/run`, { method: 'POST' }),

  ledger: (key: string) => request<{ entries: readonly LedgerRow[] }>(`/ledger/${key}`),

  /** Re-verifies the chain on demand rather than reporting a cached answer. */
  verify: (key: string) => request<Verification>(`/ledger/${key}/verify`),

  /** Edits a copy of the chain server-side; does not corrupt the stored ledger. */
  tamper: (key: string, seq: number) =>
    request<TamperResult>(`/ledger/${key}/tamper`, {
      method: 'POST',
      body: JSON.stringify({ seq }),
    }),
};

/** Cents to a display string. The API speaks in cents so nothing is lost. */
export function money(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
