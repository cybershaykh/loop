import { describe, expect, it } from 'vitest';
import { canonicalJSON } from './canonical.js';

describe('canonicalJSON', () => {
  it('sorts object keys so insertion order cannot change the hash input', () => {
    expect(canonicalJSON({ b: 1, a: 2 })).toBe(canonicalJSON({ a: 2, b: 1 }));
  });

  it('sorts keys recursively', () => {
    expect(canonicalJSON({ z: { d: 1, c: 2 }, a: 1 })).toBe(canonicalJSON({ a: 1, z: { c: 2, d: 1 } }));
  });

  it('preserves array order, which is meaningful', () => {
    expect(canonicalJSON([1, 2, 3])).not.toBe(canonicalJSON([3, 2, 1]));
  });

  it('distinguishes null from missing', () => {
    expect(canonicalJSON({ a: null })).toBe('{"a":null}');
  });

  it('rejects non-finite numbers rather than emitting invalid JSON', () => {
    expect(() => canonicalJSON(Number.NaN)).toThrow(TypeError);
    expect(() => canonicalJSON(Number.POSITIVE_INFINITY)).toThrow(TypeError);
  });

  it('rejects undefined values instead of silently dropping or nulling them', () => {
    expect(() => canonicalJSON({ a: undefined })).toThrow(TypeError);
    expect(() => canonicalJSON([undefined])).toThrow(TypeError);
  });

  it('rejects circular structures instead of hanging', () => {
    const a: Record<string, unknown> = {};
    a.self = a;
    expect(() => canonicalJSON(a)).toThrow(/circular/i);
  });

  it('does not confuse nested identical objects for a cycle', () => {
    const shared = { x: 1 };
    expect(() => canonicalJSON({ a: shared, b: shared })).not.toThrow();
  });
});
