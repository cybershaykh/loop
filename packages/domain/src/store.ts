import { verifyChain, chainRoot } from '@loop/ledger';
import type { LedgerEntry, LedgerVerification } from '@loop/shared';
import type { Clock } from './clock.js';
import { systemClock } from './clock.js';

/**
 * In-memory order store.
 *
 * The demo runs the whole loop from a fresh process on any machine, and the
 * PRD's reproducibility requirement (S4) is `pnpm setup && pnpm dev` with no
 * cloud dependency. Rather than make Postgres mandatory for the core loop,
 * the demo store is an interface with this implementation behind it; the
 * Drizzle/Postgres implementation is a substitution at the API boundary.
 *
 * The one thing this store must get right, because the ledger's integrity
 * claim depends on it: appends are serialised per order. Two concurrent
 * appends reading the same chain tip would produce two entries with the same
 * `seq` and the same `prevHash`, which is a chain fork and would make
 * `verifyChain` report the order as broken through no fault of the data. The
 * per-order promise chain below is the in-memory equivalent of the advisory
 * lock the Postgres implementation takes (PRD 4.8).
 */
export interface OrderStore {
  get(orderId: string): OrderRecord | undefined;
  put(record: OrderRecord): void;
  /** Lists order ids, newest first. The console's queue. */
  list(): readonly string[];
  /**
   * Runs `mutate` with exclusive access to one order's chain. The callback
   * receives the current record and returns the next one; the store writes
   * the result before releasing. Throws if the order is unknown.
   */
  update(orderId: string, mutate: (record: OrderRecord) => OrderRecord): Promise<OrderRecord>;
  verify(orderId: string): LedgerVerification;
}

/**
 * The store's view of an order: the aggregate plus the dispute fields the loop
 * accumulates as it moves from Buy to Learn.
 *
 * Kept separate from `Order` because the aggregate is what the domain reasons
 * about, while this is what the process persists. Merging them would let
 * transport-shaped fields leak into the policy path.
 */
export interface OrderRecord {
  readonly orderId: string;
  /** Serialised aggregate. See `order.ts` for its shape. */
  order: import('./order.js').Order;
  readonly createdAt: string;
  updatedAt: string;
}

export function createMemoryStore(clock: Clock = systemClock): MemoryOrderStore {
  return new MemoryOrderStore(clock);
}

export class MemoryOrderStore implements OrderStore {
  private readonly records = new Map<string, OrderRecord>();
  /** One promise chain per order id; the serialisation point described above. */
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly clock: Clock = systemClock) {}

  get(orderId: string): OrderRecord | undefined {
    return this.records.get(orderId);
  }

  put(record: OrderRecord): void {
    this.records.set(record.orderId, record);
  }

  list(): readonly string[] {
    return [...this.records.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => r.orderId);
  }

  async update(orderId: string, mutate: (record: OrderRecord) => OrderRecord): Promise<OrderRecord> {
    const run = async (): Promise<OrderRecord> => {
      const current = this.records.get(orderId);
      if (!current) throw new Error(`Unknown order ${orderId}`);
      const next = { ...mutate(current), updatedAt: this.clock.now().toISOString() };
      this.records.set(orderId, next);
      return next;
    };

    // Chain onto whatever is already running for this order and keep the chain
    // alive even if this turn rejects, so one failure does not wedge the queue.
    const previous = this.locks.get(orderId) ?? Promise.resolve();
    const queued = previous.then(run, run);
    this.locks.set(
      orderId,
      queued.catch(() => undefined),
    );
    return queued;
  }

  verify(orderId: string): LedgerVerification {
    const record = this.records.get(orderId);
    if (!record) throw new Error(`Unknown order ${orderId}`);
    return verifyChain(record.order.ledger);
  }

  /** Root hash of an order's chain, or the genesis value for an empty chain. */
  rootHash(orderId: string): string {
    const record = this.records.get(orderId);
    if (!record) throw new Error(`Unknown order ${orderId}`);
    return chainRoot(record.order.ledger as readonly LedgerEntry[]);
  }
}
