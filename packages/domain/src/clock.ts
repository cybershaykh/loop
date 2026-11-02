/**
 * Injectable clock.
 *
 * Time is a dependency, not an ambient fact: the demo needs to jump an order
 * past its promised ETA on cue, and the tests need day 0 and day 30 to be the
 * same run. Passing a clock keeps `new Date()` out of the domain so both are
 * possible without mocking globals.
 */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/**
 * A clock that advances by a fixed factor, for the demo's "fast-forward"
 * control (PRD env SIM_TIME_SCALE). Scale 3600 means one real second is one
 * simulated hour, which is how the demo reaches "8 days past ETA" without
 * waiting.
 */
export function scaledClock(scale: number, t0 = new Date()): Clock {
  const realStart = Date.now();
  const simStart = t0.getTime();
  return {
    now: () => new Date(simStart + (Date.now() - realStart) * scale),
  };
}

/** A clock fixed at one instant, and steppable. For tests and fixtures. */
export function fixedClock(at: Date): Clock & { set(d: Date): void; advanceDays(n: number): void } {
  let current = at.getTime();
  return {
    now: () => new Date(current),
    set(d: Date) {
      current = d.getTime();
    },
    advanceDays(n: number) {
      current += n * 86_400_000;
    },
  };
}
