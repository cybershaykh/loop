import { createHash } from 'node:crypto';
import {
  GENESIS_HASH,
  type LedgerEntry,
  type LedgerEntryType,
  type LedgerVerification,
} from '@loop/shared';
import { canonicalJSON } from './canonical.js';

/**
 * Evidence Ledger hash chain (PRD 4.8).
 *
 *   hash = sha256(prev_hash + canonicalJSON({ type, payload, seq, createdAt }))
 *
 * The first entry links to a fixed genesis value.
 *
 * HONESTY NOTE (required in the README by 4.8): this is tamper-EVIDENT inside
 * Loop's own database, not an external notarisation. Anyone who controls the
 * database can rewrite the whole chain. It proves that the record a merchant
 * submits is the record that was captured at purchase time, and that nothing
 * was edited in between — it does not prove the initial capture happened.
 */
export interface AppendInput {
  readonly orderId: string;
  readonly type: LedgerEntryType;
  readonly payload: unknown;
  readonly createdAt: string;
}

/** Computes the hash for one entry given its predecessor's hash. */
export function computeHash(
  prevHash: string,
  entry: Pick<LedgerEntry, 'type' | 'payload' | 'seq' | 'createdAt'>,
): string {
  const body = canonicalJSON({
    type: entry.type,
    payload: entry.payload,
    seq: entry.seq,
    createdAt: entry.createdAt,
  });
  return createHash('sha256').update(prevHash + body, 'utf8').digest('hex');
}

/**
 * Builds an entry to append to an existing chain. `existing` is the ordered
 * chain for the order; pass `[]` for a brand-new order.
 */
export function buildEntry(input: AppendInput, existing: readonly LedgerEntry[]): LedgerEntry {
  const prev = existing.at(-1);
  const seq = existing.length;
  const prevHash = prev ? prev.hash : GENESIS_HASH;
  const hash = computeHash(prevHash, {
    type: input.type,
    payload: input.payload,
    seq,
    createdAt: input.createdAt,
  });
  return {
    orderId: input.orderId,
    seq,
    type: input.type,
    payload: input.payload,
    prevHash,
    hash,
    createdAt: input.createdAt,
  };
}

/**
 * Verifies a full chain and returns the first sequence number that fails.
 *
 * Two independent things are checked, because they catch different attacks:
 *  1. Linkage — each entry's `prevHash` matches the previous entry's `hash`.
 *     A deleted or reordered entry breaks this.
 *  2. Content — recomputing the hash from the stored payload matches the
 *     stored hash. Editing a payload in place breaks this.
 *
 * Checking only linkage would let an attacker edit a payload and leave the
 * chain internally consistent, so both are required.
 */
export function verifyChain(entries: readonly LedgerEntry[]): LedgerVerification {
  let prevHash = GENESIS_HASH;

  for (const entry of entries) {
    if (entry.prevHash !== prevHash) {
      return { valid: false, brokenAtSeq: entry.seq, entries: entries.length, rootHash: prevHash };
    }

    const expected = computeHash(prevHash, entry);
    if (expected !== entry.hash) {
      return { valid: false, brokenAtSeq: entry.seq, entries: entries.length, rootHash: prevHash };
    }

    prevHash = entry.hash;
  }

  return { valid: true, entries: entries.length, rootHash: prevHash };
}

/**
 * The root hash is the tip of the chain. It is what the evidence packet cites
 * and what an external anchor would eventually commit to.
 */
export function chainRoot(entries: readonly LedgerEntry[]): string {
  return entries.at(-1)?.hash ?? GENESIS_HASH;
}
