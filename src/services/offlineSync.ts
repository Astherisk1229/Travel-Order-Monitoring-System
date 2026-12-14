import {
  Actor,
  DuplicateToNumberError,
  OrderConflictError,
  createTravelOrderDoc,
  deleteTravelOrderDoc,
  isOfflineError,
  updateTravelOrderFullDoc,
} from './firestoreRepository';
import { QueuedChange, getQueuedChanges, removeQueued, replaceQueued } from './offlineQueue';

export interface SyncReport {
  synced: number;
  /** Orders saved offline whose suggested TO # was taken, so they got another. */
  renumbered: { from: string; to: string; name: string }[];
  /** Changes that now need the user (conflict or error). */
  needsAttention: number;
  /** Stopped because the connection dropped again. */
  wentOffline: boolean;
}

let running: Promise<SyncReport> | null = null;

/** Sends every waiting change to the database, oldest first. Safe to call often. */
export function syncQueuedChanges(user: Actor): Promise<SyncReport> {
  if (running) return running;
  running = run(user).finally(() => {
    running = null;
  });
  return running;
}

async function run(user: Actor): Promise<SyncReport> {
  const report: SyncReport = { synced: 0, renumbered: [], needsAttention: 0, wentOffline: false };
  const waiting = getQueuedChanges().filter((c) => c.state === 'pending');
  for (const change of waiting) {
    try {
      await send(user, change, report);
      removeQueued(change.orderId);
      report.synced += 1;
    } catch (error) {
      if (isOfflineError(error)) {
        report.wentOffline = true;
        break;
      }
      replaceQueued(toProblem(change, error));
      report.needsAttention += 1;
    }
  }
  return report;
}

async function send(user: Actor, change: QueuedChange, report: SyncReport): Promise<void> {
  if (change.kind === 'create') {
    const created = await createTravelOrderDoc(user, change.input, {
      autoNumber: change.autoNumber,
      id: change.orderId,
    });
    if (created.toNumber !== change.input.toNumber) {
      report.renumbered.push({ from: change.input.toNumber, to: created.toNumber, name: created.name });
    }
    return;
  }
  if (change.kind === 'update') {
    await updateTravelOrderFullDoc(user, change.orderId, change.input, {
      expectedUpdatedAt: change.base.updatedAt,
    });
    return;
  }
  try {
    await deleteTravelOrderDoc(user, change.orderId, { expectedUpdatedAt: change.base.updatedAt });
  } catch (error) {
    // Someone else already deleted it: nothing left to decide.
    if (error instanceof OrderConflictError && error.serverOrder === null) return;
    throw error;
  }
}

function toProblem(change: QueuedChange, error: unknown): QueuedChange {
  if (error instanceof OrderConflictError && change.kind !== 'create') {
    return { ...change, state: 'conflict', problem: error.message, serverOrder: error.serverOrder };
  }
  if (error instanceof DuplicateToNumberError) {
    return {
      ...change,
      state: 'error',
      problem: `TO # ${change.kind === 'delete' ? change.base.toNumber : change.input.toNumber} is already used by another travel order. Change the number, or use the next free one.`,
    };
  }
  const msg = error instanceof Error ? error.message : String(error);
  return { ...change, state: 'error', problem: msg };
}

/** "Keep mine": overwrite the database version with the offline change. */
export function keepMine(change: QueuedChange): void {
  if (change.kind === 'create') {
    replaceQueued({ ...change, state: 'pending', problem: undefined });
    return;
  }
  const server = change.serverOrder;
  if (change.kind === 'update' && server === null) {
    // It was deleted by someone else: create it again with the same id.
    replaceQueued({
      kind: 'create',
      orderId: change.orderId,
      input: change.input,
      autoNumber: false,
      queuedAt: change.queuedAt,
      state: 'pending',
    });
    return;
  }
  replaceQueued({
    ...change,
    base: server ?? change.base,
    serverOrder: undefined,
    state: 'pending',
    problem: undefined,
  });
}

/** "Keep theirs" / discard: drop the offline change. */
export function discardChange(change: QueuedChange): void {
  removeQueued(change.orderId);
}

/** For a new order whose typed TO # was taken: take the next free number instead. */
export function useNextFreeNumber(change: QueuedChange): void {
  if (change.kind !== 'create') return;
  replaceQueued({ ...change, autoNumber: true, state: 'pending', problem: undefined });
}
