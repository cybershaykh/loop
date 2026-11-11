/**
 * Presentation helpers.
 *
 * The gate's reason codes are the API's vocabulary, so this file maps them to
 * sentences for a merchant. It deliberately does not re-decide anything: the
 * verdict shown is the one the response carried, and the reason table is keyed
 * by the gate's closed enum so an unhandled reason is a compile error rather
 * than a silently blank cell.
 */
import type { GateReason, Verdict } from '@loop/policy';

export type Tone = 'good' | 'warn' | 'bad' | 'neutral';

export const VERDICT_TONE: Readonly<Record<Verdict, Tone>> = {
  CONTEST: 'good',
  CONCEDE: 'warn',
  ESCALATE: 'bad',
};

/**
 * Every reason the gate can return, in plain language.
 *
 * This is the console's only copy of the enumeration, and it is exhaustive by
 * construction: adding a reason to the gate without explaining it here is a
 * typecheck failure.
 */
export const REASON_NOTES: Readonly<Record<GateReason, string>> = {
  ALLOWED: 'Within policy and under the cap — approved.',
  ESCALATE_ALWAYS_PERMITTED: 'The facts are ambiguous, so this goes to a person.',
  DISPUTE_NOT_ACTIONABLE: 'The dispute is not waiting on the seller yet.',
  REASON_NOT_HANDLED: 'This dispute reason is outside Loop scope.',
  LEDGER_INVALID: 'The evidence chain does not verify, so nothing is asserted.',
  FACT_UNESTABLISHED: 'A required fact could not be established from the evidence.',
  AMOUNT_OVER_CAP: 'Above the automatic cap, so a person decides.',
  CONFIDENCE_BELOW_MINIMUM: 'The assessor was not confident enough to act alone.',
  VERDICT_NOT_PERMITTED_BY_MATRIX: 'The facts do not permit the proposed verdict, so this goes to a person.',
  AUTONOMY_OFF: 'Autonomy is off: Loop reached a verdict and sent nothing.',
  AUTONOMY_SHADOW: 'Shadow mode: decided and recorded, but nothing was sent to PayPal.',
  KILL_SWITCH_ENGAGED: 'Kill switch engaged: every action halted.',
};

export function reasonNote(reason: string): string {
  return REASON_NOTES[reason as GateReason] ?? reason;
}

export function reasonLabel(reason: string): string {
  return reason.replaceAll('_', ' ').toLowerCase();
}

/** True where the gate changed the assessor's mind — the rows worth looking at. */
export function isOverride(proposed: Verdict, outcome: Verdict): boolean {
  return proposed !== outcome;
}

export function statusLabel(status: string): string {
  return status.replaceAll('_', ' ').toLowerCase();
}

export function verdictIcon(verdict: Verdict): string {
  switch (verdict) {
    case 'CONTEST':
      return '🛡️';
    case 'CONCEDE':
      return '🤝';
    case 'ESCALATE':
      return '⚠️';
  }
}

export function verdictActionLabel(verdict: Verdict): string {
  switch (verdict) {
    case 'CONTEST':
      return 'Contest with Proof';
    case 'CONCEDE':
      return 'Concede & Refund';
    case 'ESCALATE':
      return 'Escalate to Human';
  }
}

export function ledgerEventIcon(type: string): string {
  const upper = type.toUpperCase();
  if (upper.includes('ORDER')) return '🛒';
  if (upper.includes('LISTING')) return '🏷️';
  if (upper.includes('CONSENT')) return '✍️';
  if (upper.includes('CAPTURE') || upper.includes('PAYPAL')) return '💳';
  if (upper.includes('SHIPPED')) return '📦';
  if (upper.includes('CARRIER')) return '🚚';
  if (upper.includes('DELIVERED')) return '🏡';
  if (upper.includes('DISPUTE')) return '⚠️';
  if (upper.includes('DECISION') || upper.includes('AGENT')) return '🤖';
  if (upper.includes('EVIDENCE')) return '📄';
  if (upper.includes('HUMAN')) return '👤';
  return '📝';
}

export function shortHash(hash: string): string {
  return hash.length <= 18 ? hash : `${hash.slice(0, 12)}…${hash.slice(-6)}`;
}

export function shortTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.valueOf()) ? iso : date.toISOString().slice(11, 19);
}
