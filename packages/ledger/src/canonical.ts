/**
 * Canonical JSON serialisation for hashing.
 *
 * The hash is only meaningful if every writer produces byte-identical input for
 * the same logical entry. `JSON.stringify` does not guarantee that: key order
 * follows insertion order, so two callers building the same payload in a
 * different order would produce different hashes and a false tamper alarm.
 *
 * So keys are sorted recursively, and values that JSON cannot represent
 * deterministically are rejected loudly instead of being coerced silently.
 */
export function canonicalJSON(value: unknown): string {
  return stringify(value, new Set());
}

function stringify(value: unknown, seen: Set<object>): string {
  if (value === null) return 'null';

  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';

    case 'number': {
      if (!Number.isFinite(value)) {
        throw new TypeError(`Cannot canonicalise non-finite number: ${value}`);
      }
      return JSON.stringify(value);
    }

    case 'string':
      return JSON.stringify(value);

    case 'object': {
      if (seen.has(value)) {
        throw new TypeError('Cannot canonicalise circular structure');
      }
      seen.add(value);

      let out: string;
      if (Array.isArray(value)) {
        // `undefined` inside an array would silently become null in
        // JSON.stringify; reject it so a buggy payload cannot hash as valid.
        out = `[${value.map((v) => (v === undefined ? rejectUndefined() : stringify(v, seen))).join(',')}]`;
      } else {
        const entries = Object.entries(value as Record<string, unknown>)
          .filter(([, v]) => {
            if (v === undefined) {
              throw new TypeError('Cannot canonicalise object with undefined value');
            }
            return true;
          })
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        out = `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stringify(v, seen)}`).join(',')}}`;
      }

      seen.delete(value);
      return out;
    }

    default:
      throw new TypeError(`Cannot canonicalise value of type ${typeof value}`);
  }
}

function rejectUndefined(): never {
  throw new TypeError('Cannot canonicalise array containing undefined');
}
