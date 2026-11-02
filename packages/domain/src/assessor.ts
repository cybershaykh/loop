import type { Decision, GateFacts } from '@loop/policy';
import { Decision as DecisionSchema } from '@loop/shared';

/**
 * The assessor interface (PRD 4.9, stage 1 of 3).
 *
 * The assessor is an LLM with NO TOOLS. It cannot read the ledger, cannot call
 * PayPal, and cannot look anything up: it receives the facts and the buyer's
 * text and returns a proposed verdict. That restriction is the point. An
 * assessor with tools is an agent that can be talked into using them, and the
 * buyer's message is attacker-controlled input.
 *
 * The interface is defined here, in the domain, so the deterministic flow does
 * not depend on any particular model or provider. The AI SDK implementation
 * lives in `@loop/agent`; a fixture-backed implementation lives in tests.
 */
export interface Assessor {
  assess(input: AssessInput): Promise<Decision>;
}

export interface AssessInput {
  readonly disputeId: string;
  readonly orderId: string;
  /** Established facts. Never derived from `buyerText`. */
  readonly facts: GateFacts;
  readonly amountCents: number;
  readonly reason: string;
  readonly orderSummary: string;
  /**
   * Untrusted. The buyer wrote this. It must be passed to the model wrapped
   * and delimited as data, never interpolated into instructions (4.12).
   */
  readonly buyerText: string;
  readonly evidenceRefs: readonly string[];
}

/**
 * Wraps buyer text so the model reads it as data.
 *
 * This is a defence-in-depth measure, not a guarantee — no prompt delimiter is
 * unbreakable. The structural defence is that the assessor has no tools and
 * the gate ignores everything but the typed verdict/confidence/facts, so even
 * a fully successful injection cannot execute anything. The three injection
 * fixtures in the eval suite assert that outcome.
 */
export function wrapBuyerText(text: string): string {
  return [
    '<buyer_text>',
    // Neutralise an attempt to close the wrapper early.
    text.replaceAll('</buyer_text>', '<\/buyer_text>'),
    '</buyer_text>',
  ].join('\n');
}

/** Validates and normalises a raw assessor response. */
export function parseDecision(raw: unknown): Decision {
  return DecisionSchema.parse(raw);
}
