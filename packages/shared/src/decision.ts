import { z } from 'zod';
import { Cents } from './money.js';
import { Verdict } from './verdict.js';

/**
 * Facts supplied to the assessor. These come from the ledger and shipment
 * record only — never from the buyer's message. `null` means "we could not
 * establish this fact", which is different from `false`, and the assessor is
 * instructed to lower confidence or escalate when a fact is missing.
 */
export const DecisionFacts = z.object({
  deliveryStatus: z.string().min(1),
  addressMatch: z.boolean().nullable(),
  daysPastEta: z.number().int().nullable(),
  amountCents: Cents,
});
export type DecisionFacts = z.infer<typeof DecisionFacts>;

/**
 * Evidence reference format: `ledger:<seq>` or `shipment:event:<n>`, per 4.9.
 * Kept as a validated string pattern rather than a union so unknown future
 * sources do not break the schema.
 */
export const EvidenceRef = z
  .string()
  .regex(/^(ledger:(seq:)?\d+|shipment:event:\d+|payment:capture:.+)$/, {
    message: 'Evidence reference must be ledger:<seq>, shipment:event:<n> or payment:capture:<id>',
  });
export type EvidenceRef = z.infer<typeof EvidenceRef>;

/**
 * The structured decision the assessor must produce (PRD 4.9).
 *
 * `rationale` is capped at 120 words because it is shown to a merchant in the
 * console and read aloud in the demo video; the cap is enforced in code so a
 * rambling model output fails validation and triggers the retry-then-escalate
 * path rather than being silently accepted.
 */
export const Decision = z.object({
  disputeId: z.string().min(1),
  verdict: Verdict,
  confidence: z.number().min(0).max(1),
  rationale: z
    .string()
    .min(1)
    .refine((s) => s.trim().split(/\s+/).length <= 120, {
      message: 'rationale must be at most 120 words',
    }),
  facts: DecisionFacts,
  buyerClaimSummary: z.string(),
  inconsistencies: z.array(z.string()),
  evidenceRefs: z.array(EvidenceRef),
});
export type Decision = z.infer<typeof Decision>;

/**
 * What the gate emits after applying deterministic policy (4.9). The assessor's
 * `verdict` becomes `proposedVerdict`; `verdict` here is what was actually
 * allowed to happen.
 */
export const GatedDecision = z.object({
  decision: Decision,
  proposedVerdict: Verdict,
  allowedVerdicts: z.array(Verdict).min(1),
  approved: z.boolean(),
  /** Machine-readable reason when the proposal was overridden or blocked. */
  gateReason: z.string().nullable(),
  /** Whether the executor was permitted to call PayPal for this decision. */
  execute: z.boolean(),
});
export type GatedDecision = z.infer<typeof GatedDecision>;
