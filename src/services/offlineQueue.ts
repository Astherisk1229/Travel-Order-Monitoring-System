import { TravelOrder, TravelOrderInput } from '../types/travelOrder';

/**
 * Changes made while offline, kept in this browser (localStorage) until they
 * reach the database. One entry per order: later changes to the same order are
 * merged into its entry, so the queue never replays an order out of order.
 */
export type QueuedChange =
  | {
      kind: 'create';
      orderId: string;
      input: TravelOrderInput;
      /** true: the TO # is a suggestion; the next free number is used on sync. */
      autoNumber: boolean;
      queuedAt: string;
      state: QueueState;
      problem?: string;
    }
  | {
      kind: 'update';
      orderId: string;
      input: TravelOrderInput;
      /** The order as it was before the first offline change (for conflict checks). */
      base: TravelOrder;
      queuedAt: string;
      state: QueueState;
      problem?: string;
      /** Set on conflict: the order as it is now in the database (null = deleted). */
      serverOrder?: TravelOrder | null;
    }
  | {
      kind: 'delete';
      orderId: string;
      base: TravelOrder;
      queuedAt: string;
      state: QueueState;
      problem?: string;
      serverOrder?: TravelOrder | null;
    };

export type QueueState = 'pending' | 'conflict' | 'error';

const STORAGE_KEY = 'toms_offline_queue_v1';

type Listener = (changes: QueuedChange[]) => void;
const listeners = new Set<Listener>();
let cache: QueuedChange[] | null = null;

function read(): QueuedChange[] {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    cache = Array.isArray(parsed) ? parsed : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: QueuedChange[]): void {
  cache = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the change still shows until the tab closes.
  }
  for (const l of listeners) l(next);
}

// Another tab changed the queue.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return;
    cache = null;
    const next = read();
    for (const l of listeners) l(next);
  });
}

export function getQueuedChanges(): QueuedChange[] {
  return read();
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function findQueued(orderId: string): QueuedChange | undefined {
  return read().find((c) => c.orderId === orderId);
}

function upsert(change: QueuedChange): void {
  const list = read().filter((c) => c.orderId !== change.orderId);
  write([...list, change]);
}

export function removeQueued(orderId: string): void {
  write(read().filter((c) => c.orderId !== orderId));
}

export function replaceQueued(change: QueuedChange): void {
  const list = read();
  const i = list.findIndex((c) => c.orderId === change.orderId);
  if (i === -1) return;
  const next = [...list];
  next[i] = change;
  write(next);
}

export function queueCreate(orderId: string, input: TravelOrderInput, autoNumber: boolean): void {
  upsert({
    kind: 'create',
    orderId,
    input,
    autoNumber,
    queuedAt: new Date().toISOString(),
    state: 'pending',
  });
}

/**
 * Queue a full new version of an order. `current` is the order as the user
 * sees it (database version with any earlier offline change applied).
 */
export function queueUpdate(current: TravelOrder, input: TravelOrderInput): void {
  const existing = findQueued(current.id);
  if (existing?.kind === 'create') {
    // Still only on this device: just change what will be created.
    const autoNumber = existing.autoNumber && input.toNumber === existing.input.toNumber;
    upsert({ ...existing, input, autoNumber, state: 'pending', problem: undefined });
    return;
  }
  if (existing?.kind === 'update') {
    upsert({ ...existing, input, state: existing.state === 'conflict' ? 'conflict' : 'pending', problem: existing.state === 'conflict' ? existing.problem : undefined });
    return;
  }
  upsert({
    kind: 'update',
    orderId: current.id,
    input,
    base: stripSync(current),
    queuedAt: new Date().toISOString(),
    state: 'pending',
  });
}

export function queueDelete(current: TravelOrder): void {
  const existing = findQueued(current.id);
  if (existing?.kind === 'create') {
    // Never reached the database: nothing to delete there.
    removeQueued(current.id);
    return;
  }
  upsert({
    kind: 'delete',
    orderId: current.id,
    base: existing?.kind === 'update' || existing?.kind === 'delete' ? existing.base : stripSync(current),
    queuedAt: new Date().toISOString(),
    state: 'pending',
  });
}

function stripSync(order: TravelOrder): TravelOrder {
  const { syncState: _ignored, ...rest } = order;
  void _ignored;
  return rest;
}

export function inputOf(order: TravelOrder): TravelOrderInput {
  return {
    toNumber: order.toNumber,
    entryDate: order.entryDate,
    name: order.name,
    travelStartDate: order.travelStartDate,
    travelEndDate: order.travelEndDate,
    destination: order.destination,
    classification: order.classification,
    status: order.status,
    remarks: order.remarks,
  };
}

/** The orders as the user should see them: database orders plus queued changes. */
export function applyQueue(serverOrders: TravelOrder[], changes: QueuedChange[]): TravelOrder[] {
  if (changes.length === 0) return serverOrders;
  const byId = new Map(changes.map((c) => [c.orderId, c]));
  const out: TravelOrder[] = [];
  for (const o of serverOrders) {
    const c = byId.get(o.id);
    if (!c) {
      out.push(o);
      continue;
    }
    if (c.kind === 'delete') {
      // Hidden while waiting; shown again if the delete needs a decision.
      if (c.state !== 'pending') out.push({ ...o, syncState: c.state });
      continue;
    }
    if (c.kind === 'update') {
      out.push({ ...o, ...c.input, syncState: c.state });
      continue;
    }
    // create already in the database (synced but queue not cleared yet)
    out.push(o);
  }
  const serverIds = new Set(serverOrders.map((o) => o.id));
  const created: TravelOrder[] = [];
  for (const c of changes) {
    if (c.kind === 'create' && !serverIds.has(c.orderId)) {
      created.push({
        id: c.orderId,
        ownerId: 'shared',
        ...c.input,
        createdAt: c.queuedAt,
        updatedAt: c.queuedAt,
        syncState: c.state,
      });
    }
    if (c.kind === 'update' && !serverIds.has(c.orderId) && c.state !== 'pending') {
      // Deleted by someone else while this edit waited: keep it visible.
      created.push({ ...c.base, ...c.input, syncState: c.state });
    }
  }
  created.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return [...created, ...out];
}
