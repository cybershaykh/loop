import { z } from 'zod';

/**
 * The three verdicts from PRD 4.9. ESCALATE is always permitted by the policy
 * gate; the other two are only permitted when the verdict matrix allows them.
 */
export const Verdict = z.enum(['CONTEST', 'CONCEDE', 'ESCALATE']);
export type Verdict = z.infer<typeof Verdict>;

/**
 * Dispute reasons. MVP handles ITEM_NOT_RECEIVED only; everything else
 * escalates (PRD 4.9 verdict matrix preamble).
 */
export const DisputeReason = z.enum([
  'ITEM_NOT_RECEIVED',
  'NOT_AS_DESCRIBED',
  'UNAUTHORIZED',
  'DUPLICATE',
  'OTHER',
]);
export type DisputeReason = z.infer<typeof DisputeReason>;

export const MVP_HANDLED_REASONS: readonly DisputeReason[] = ['ITEM_NOT_RECEIVED'];

/**
 * PayPal dispute lifecycle states. Loop only acts when the dispute is
 * WAITING_FOR_SELLER_RESPONSE; any other state means "no action" per 4.9.
 */
export const DisputeStatus = z.enum([
  'OPEN',
  'WAITING_FOR_BUYER_RESPONSE',
  'WAITING_FOR_SELLER_RESPONSE',
  'UNDER_REVIEW',
  'RESOLVED',
  'OTHER',
]);
export type DisputeStatus = z.infer<typeof DisputeStatus>;

/** Autonomy modes from PRD 4.12. Default is `shadow`. */
export const AutonomyMode = z.enum(['off', 'shadow', 'on']);
export type AutonomyMode = z.infer<typeof AutonomyMode>;
