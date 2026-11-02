import { describe, expect, it } from 'vitest';
import { fixedClock, scaledClock, systemClock } from './clock.js';

describe('fixedClock', () => {
  it('reports the fixed instant until it is moved', () => {
    const clock = fixedClock(new Date('2026-03-01T12:00:00.000Z'));
    expect(clock.now().toISOString()).toBe('2026-03-01T12:00:00.000Z');
    expect(clock.now().toISOString()).toBe('2026-03-01T12:00:00.000Z');
  });

  it('sets and advances by whole days, which is how the demo reaches a late parcel', () => {
    const clock = fixedClock(new Date('2026-03-01T12:00:00.000Z'));
    clock.advanceDays(8);
    expect(clock.now().toISOString()).toBe('2026-03-09T12:00:00.000Z');
    clock.set(new Date('2026-04-01T00:00:00.000Z'));
    expect(clock.now().toISOString()).toBe('2026-04-01T00:00:00.000Z');
  });
});

describe('scaledClock', () => {
  // The scale is the demo's fast-forward control (SIM_TIME_SCALE). The exact
  // elapsed milliseconds are wall-clock dependent, so this asserts the contract
  // rather than a fixed instant: it starts at t0 and moves forward.
  it('starts at t0 and advances faster than real time', () => {
    const t0 = new Date('2026-03-01T12:00:00.000Z');
    const clock = scaledClock(3600, t0);
    const first = clock.now().getTime();
    expect(first).toBeGreaterThanOrEqual(t0.getTime());

    const busyUntil = Date.now() + 25;
    while (Date.now() < busyUntil) {
      /* let real time pass so the scaled clock has something to scale */
    }
    // At scale 3600 a few real milliseconds are seconds of simulated time.
    expect(clock.now().getTime()).toBeGreaterThan(first);
  });

  it('moves at real time when the scale is 1', () => {
    const t0 = new Date('2026-03-01T12:00:00.000Z');
    const clock = scaledClock(1, t0);
    const drift = clock.now().getTime() - t0.getTime();
    // Less than a second of drift for a clock constructed microseconds ago.
    expect(drift).toBeGreaterThanOrEqual(0);
    expect(drift).toBeLessThan(1_000);
  });
});

describe('systemClock', () => {
  it('reports a plausible current instant', () => {
    expect(systemClock.now().getTime()).toBeGreaterThan(
      new Date('2026-01-01T00:00:00.000Z').getTime(),
    );
  });
});
