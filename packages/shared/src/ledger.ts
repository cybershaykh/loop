import { z } from 'zod';

/**
 * The 13 entry types from PRD 4.8. Order matters: they are appended in
 * lifecycle order, and the demo reads them top to bottom as the story of the
 * order.
 */
export const LedgerEntryType = z.enum([
  'LISTING_SHOWN',
  'CART_CHANGED',
  'CONSENT_GIVEN',
  'ORDER_CREATED',
  'PAYPAL_CAPTURED',
  'SHIPPED',
  'CARRIER_EVENT',
  'DELIVERED',
  'DISPUTE_OPENED',
  'AGENT_DECISION',
  'EVIDENCE_SUBMITTED',
  'HUMAN_ACTION',
]);
export type LedgerEntryType = z.infer<typeof LedgerEntryType>;

/** Fixed genesis value for the first entry in every chain (PRD 4.8). */
export const GENESIS_HASH = '0'.repeat(64);

export const LedgerEntry = z.object({
  orderId: z.string().min(1),
  seq: z.number().int().nonnegative(),
  type: LedgerEntryType,
  payload: z.unknown(),
  prevHash: z.string().length(64),
  hash: z.string().length(64),
  createdAt: z.string(),
});
export type LedgerEntry = z.infer<typeof LedgerEntry>;

/**
 * Result of GET /ledger/:orderId/verify (PRD 4.8). `brokenAtSeq` is the first
 * entry whose hash does not match its predecessor — that is what the console
 * highlights red during the tamper demo.
 */
export const LedgerVerification = z.object({
  valid: z.boolean(),
  brokenAtSeq: z.number().int().nonnegative().optional(),
  entries: z.number().int().nonnegative(),
  rootHash: z.string().length(64),
});
export type LedgerVerification = z.infer<typeof LedgerVerification>;
