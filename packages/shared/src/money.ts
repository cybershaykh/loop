import { z } from 'zod';

/**
 * All money in Loop is integer minor units (cents). Floats are never used for
 * amounts: they round, and a rounding error in a dispute amount is a real bug.
 * PRD 4.7 stores every amount as `*_cents`.
 */
export const Cents = z.number().int().nonnegative();
export type Cents = z.infer<typeof Cents>;

export const Currency = z.string().length(3).toUpperCase();
export type Currency = z.infer<typeof Currency>;

export function formatCents(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}
