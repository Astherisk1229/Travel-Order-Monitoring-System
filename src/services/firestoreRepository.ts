import {
  collection,
  deleteField,
  doc,
  DocumentData,
  DocumentSnapshot,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CLASSIFICATIONS,
  Classification,
  ORDER_STATUSES,
  OrderStatus,
  TravelOrder,
  TravelOrderInput,
} from '../types/travelOrder';

const COLLECTION_PATH = 'travelOrders';
// One document per TO number (id = the TO number). Creating it fails if it
// already exists, which is what makes TO numbers unique across all users.
const LOCKS_PATH = 'toNumberLocks';
// One document per two-digit year holding the last auto-issued sequence.
const COUNTERS_PATH = 'toCounters';
// Firestore batches: stay well under the per-commit write limit.
const BATCH_WRITE_LIMIT = 400;
const LOCAL_STORAGE_KEY = 'toms_travel_orders_v1';

/**
 * The app has no sign-in: everyone who opens it shares one set of records.
 * New orders and TO # reservations are stamped with this owner id.
 */
export interface Actor {
  uid: string;
}
export const SHARED_ACTOR: Actor = { uid: 'shared' };

// Blueprint constraints (kept synchronized with firebase-blueprint.json & firestore.rules)
const LIMITS = {
  toNumberMin: 7,
  toNumberMax: 12,
  toNumberPattern: /^\d{2}-\d{4,}$/,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  nameMax: 120,
  destinationMax: 500,
  remarksMax: 500,
};

function isRealDate(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  if (y < 2000 || y > 2099) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Returns a reason the order would be rejected, or null when it is valid. */
export function getTravelOrderInputProblem(input: TravelOrderInput): string | null {
  try {
    sanitizeAndValidateInput(input);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

function sanitizeAndValidateInput(input: TravelOrderInput): TravelOrderInput {
  const toNumber = input.toNumber.trim().slice(0, LIMITS.toNumberMax);
  const entryDate = input.entryDate.trim();
  const name = input.name.trim().slice(0, LIMITS.nameMax);
  const travelStartDate = input.travelStartDate.trim();
  const travelEndDate = input.travelEndDate.trim();
  const destination = input.destination.trim().slice(0, LIMITS.destinationMax);
  const remarks = (input.remarks ?? '').trim().slice(0, LIMITS.remarksMax);

  if (!LIMITS.toNumberPattern.test(toNumber) || toNumber.length < LIMITS.toNumberMin) {
    throw new Error(`Invalid TO Number "${toNumber}". Expected format YY-NNNN.`);
  }
  if (
    !LIMITS.datePattern.test(entryDate) ||
    !LIMITS.datePattern.test(travelStartDate) ||
    !LIMITS.datePattern.test(travelEndDate)
  ) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }
  for (const [label, value] of [
    ['Entry date', entryDate],
    ['Travel start date', travelStartDate],
    ['Travel end date', travelEndDate],
  ] as const) {
    if (!isRealDate(value)) {
      throw new Error(`${label} ${value} is not a real calendar date between 2000 and 2099.`);
    }
  }
  if (travelEndDate < travelStartDate) {
    throw new Error('Travel end date must be on or after start date.');
  }
  if (!name) {
    throw new Error('Traveller name is required.');
  }
  if (!destination) {
    throw new Error('Destination is required.');
  }
  if (!CLASSIFICATIONS.includes(input.classification)) {
    throw new Error('Invalid classification.');
  }
  if (!ORDER_STATUSES.includes(input.status)) {
    throw new Error('Invalid status.');
  }

  return {
    toNumber,
    entryDate,
    name,
    travelStartDate,
    travelEndDate,
    destination,
    classification: input.classification as Classification,
    status: input.status as OrderStatus,
    remarks,
  };
}

export class DuplicateToNumberError extends Error {
  constructor(public readonly toNumbers: string[]) {
    super(
      toNumbers.length === 1
        ? `TO # ${toNumbers[0]} is already used by another travel order.`
        : `${toNumbers.length} TO numbers are already used by other travel orders: ${toNumbers
            .slice(0, 10)
            .join(', ')}${toNumbers.length > 10 ? ', …' : ''}.`
    );
    this.name = 'DuplicateToNumberError';
  }
}

function lockRef(toNumber: string) {
  return doc(db, LOCKS_PATH, toNumber);
}

function counterRef(yy: string) {
  return doc(db, COUNTERS_PATH, yy);
}

/**
 * Live value of the shared auto-number counter for a two-digit year: the
 * last auto-issued sequence, or null when there is none yet.
 */
export function subscribeToCounter(yy: string, onValue: (last: number | null) => void): () => void {
  return onSnapshot(
    counterRef(yy),
    (snap) => onValue(snap.exists() ? Number(snap.data().last) || 0 : null),
    () => onValue(null)
  );
}

function splitToNumber(toNumber: string): { yy: string; seq: number } | null {
  const match = toNumber.match(/^(\d{2})-(\d+)$/);
  if (!match) return null;
  return { yy: match[1], seq: Number.parseInt(match[2], 10) };
}

function formatToNumber(yy: string, seq: number): string {
  return `${yy}-${String(seq).padStart(4, '0')}`;
}

function rethrowAsFirestoreError(error: unknown, op: OperationType, path: string): never {
  if (error instanceof DuplicateToNumberError) throw error;
  if (error instanceof OrderConflictError) throw error;
  if (error instanceof Error && error.name === 'ToNumberAllocationError') throw error;
  handleFirestoreError(error, op, path);
}

function isPermissionDenied(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  return code.includes('permission-denied');
}

/**
 * Runs a TO-number transaction, retrying when another save won the race.
 * When two saves reserve the same number at once, the loser's write is
 * rejected by the rules (a reservation can't be overwritten) instead of being
 * retried by Firestore, so retry here; the retry re-reads and picks another
 * number (or reports the duplicate for a manually typed one).
 */
async function withRaceRetry<T>(fn: () => Promise<T>): Promise<T> {
  const MAX_ATTEMPTS = 6;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (!isPermissionDenied(error) || attempt >= MAX_ATTEMPTS) throw error;
      await new Promise((r) => setTimeout(r, 50 * attempt + Math.random() * 100));
    }
  }
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export function createDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `to_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function snapshotToOrder(id: string, d: DocumentData): TravelOrder {
  return {
    id,
    ownerId: typeof d.ownerId === 'string' ? d.ownerId : undefined,
    toNumber: String(d.toNumber ?? ''),
    entryDate: String(d.entryDate ?? ''),
    name: String(d.name ?? ''),
    travelStartDate: String(d.travelStartDate ?? ''),
    travelEndDate: String(d.travelEndDate ?? ''),
    destination: String(d.destination ?? ''),
    classification: d.classification as Classification,
    status: d.status as OrderStatus,
    remarks: String(d.remarks ?? ''),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
    ...(d.deletedAt ? { deletedAt: timestampToIso(d.deletedAt) } : {}),
  };
}

export function subscribeTravelOrders(
  user: Actor,
  onData: (orders: TravelOrder[], fromServer: boolean) => void,
  onError: (err: Error) => void
): () => void {
  const colRef = collection(db, COLLECTION_PATH);
  // No limit(): every order is loaded, so lists, counts,
  // export, calendar, summary and TO numbering never silently miss records.
  void user;
  const q = query(colRef);

  // fromServer tells "the database really has these orders" apart from
  // "this is only what this device had saved" (e.g. a new PC that cannot
  // reach the database yet, which would otherwise look empty).
  let lastFromServer: boolean | null = null;
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const fromServer = !snapshot.metadata.fromCache;
      if (snapshot.docChanges().length === 0 && fromServer === lastFromServer) return;
      lastFromServer = fromServer;
      const items: TravelOrder[] = snapshot.docs.map((snap) => snapshotToOrder(snap.id, snap.data()));

      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items, fromServer);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_PATH);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export interface CreateOrderOptions {
  /** Use this document id (orders saved offline already have one). */
  id?: string;
  /**
   * true: input.toNumber is only a preview. The real number is issued on the
   * server side (counter + lock in one transaction), so two people saving at
   * the same moment never get the same number.
   * false: input.toNumber was typed by the user and is reserved as-is.
   */
  autoNumber?: boolean;
}

const MAX_LINEAR_PROBES = 20;
const MAX_TOTAL_PROBES = 60;

export async function createTravelOrderDoc(
  user: Actor,
  input: TravelOrderInput,
  options: CreateOrderOptions = {}
): Promise<TravelOrder> {
  const clean = sanitizeAndValidateInput(input);
  const parts = splitToNumber(clean.toNumber);
  if (!parts) throw new Error(`Invalid TO Number "${clean.toNumber}". Expected format YY-NNNN.`);
  const id = options.id ?? createDocId();
  const orderRef = doc(db, COLLECTION_PATH, id);

  try {
    const toNumber = await withRaceRetry(() => runTransaction(db, async (tx) => {
      // An order saved offline may already have reached the database on an
      // earlier sync attempt: never create it twice.
      if (options.id) {
        const existing = await tx.get(orderRef);
        if (existing.exists()) return String(existing.data().toNumber ?? clean.toNumber);
      }
      const cRef = counterRef(parts.yy);
      const counterSnap = await tx.get(cRef);
      const last = counterSnap.exists() ? Number(counterSnap.data().last) || 0 : 0;

      let issued: string;
      let issuedSeq: number;
      if (options.autoNumber) {
        // Start after the shared counter, which only auto numbers move, so a
        // typed number far ahead (a typo) never drags the sequence along.
        // With no counter yet, start from the preview.
        let seq = counterSnap.exists() ? last + 1 : parts.seq;
        let step = 1;
        let found: number | null = null;
        for (let probe = 0; probe < MAX_TOTAL_PROBES; probe++) {
          const snap = await tx.get(lockRef(formatToNumber(parts.yy, seq)));
          if (!snap.exists()) {
            found = seq;
            break;
          }
          // Numbers taken by orders that predate the counter: walk forward,
          // then gallop so a missing counter cannot stall the save.
          if (probe >= MAX_LINEAR_PROBES) step *= 2;
          seq += step;
        }
        if (found === null) {
          const err = new Error(
            'Could not find a free TO number. Please try again, or type the TO # manually.'
          );
          err.name = 'ToNumberAllocationError';
          throw err;
        }
        issuedSeq = found;
        issued = formatToNumber(parts.yy, found);
      } else {
        issued = clean.toNumber;
        issuedSeq = parts.seq;
        const snap = await tx.get(lockRef(issued));
        if (snap.exists()) throw new DuplicateToNumberError([issued]);
      }

      if (options.autoNumber && issuedSeq > last) tx.set(cRef, { last: issuedSeq });
      tx.set(lockRef(issued), { orderId: id, ownerId: user.uid });
      tx.set(orderRef, {
        ownerId: user.uid,
        ...clean,
        toNumber: issued,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return issued;
    }));

    const nowIso = new Date().toISOString();
    return {
      id,
      ownerId: user.uid,
      ...clean,
      toNumber,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    rethrowAsFirestoreError(error, OperationType.CREATE, `${COLLECTION_PATH}/${id}`);
  }
}

/** The order was changed on the server after the version this edit started from. */
export class OrderConflictError extends Error {
  constructor(public readonly serverOrder: TravelOrder | null) {
    super(
      serverOrder
        ? 'Someone else changed this travel order while your change was waiting to sync.'
        : 'Someone else deleted this travel order while your change was waiting to sync.'
    );
    this.name = 'OrderConflictError';
  }
}

export interface WriteGuard {
  /**
   * The updatedAt of the version the change was made on. When set and the
   * order on the server has a different one (or is gone), OrderConflictError
   * is thrown instead of overwriting.
   */
  expectedUpdatedAt?: string;
}

/**
 * Every write below is a transaction. Firestore transactions fail when the
 * client is offline instead of being queued silently, so the caller can keep
 * the change in its own offline queue and check it for conflicts later.
 */
export async function updateTravelOrderStatusDoc(
  id: string,
  status: OrderStatus,
  guard: WriteGuard = {}
): Promise<void> {
  if (!ORDER_STATUSES.includes(status)) {
    throw new Error('Invalid status.');
  }
  const docRef = doc(db, COLLECTION_PATH, id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      checkGuard(snap, guard);
      if (!snap.exists()) {
        throw new Error('This travel order was deleted by someone else.');
      }
      tx.update(docRef, { status, updatedAt: serverTimestamp() });
    });
  } catch (error) {
    rethrowAsFirestoreError(error, OperationType.UPDATE, `${COLLECTION_PATH}/${id}`);
  }
}

/**
 * Sets the same status on many orders at once (e.g. closing old imported
 * trips). Needs a connection; writes in batches under the Firestore limit.
 * Returns how many were saved.
 */
export async function updateTravelOrderStatusBulk(
  ids: string[],
  status: OrderStatus
): Promise<number> {
  if (!ORDER_STATUSES.includes(status)) {
    throw new Error('Invalid status.');
  }
  let saved = 0;
  for (let i = 0; i < ids.length; i += BATCH_WRITE_LIMIT) {
    const chunk = ids.slice(i, i + BATCH_WRITE_LIMIT);
    const batch = writeBatch(db);
    for (const id of chunk) {
      batch.update(doc(db, COLLECTION_PATH, id), { status, updatedAt: serverTimestamp() });
    }
    try {
      await batch.commit();
      saved += chunk.length;
    } catch (error) {
      if (saved > 0) {
        throw new Error(
          `Stopped after ${saved} of ${ids.length} orders were updated. Try again to finish the rest. (${
            error instanceof Error ? error.message : String(error)
          })`
        );
      }
      rethrowAsFirestoreError(error, OperationType.UPDATE, COLLECTION_PATH);
    }
  }
  return saved;
}

function checkGuard(snap: DocumentSnapshot, guard: WriteGuard): void {
  if (guard.expectedUpdatedAt === undefined) return;
  if (!snap.exists()) throw new OrderConflictError(null);
  const server = snapshotToOrder(snap.id, snap.data());
  if (server.updatedAt !== guard.expectedUpdatedAt) throw new OrderConflictError(server);
}

export async function updateTravelOrderFullDoc(
  user: Actor,
  id: string,
  input: TravelOrderInput,
  guard: WriteGuard = {}
): Promise<void> {
  const clean = sanitizeAndValidateInput(input);
  const docRef = doc(db, COLLECTION_PATH, id);

  try {
    await withRaceRetry(() => runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(docRef);
      checkGuard(orderSnap, guard);
      if (!orderSnap.exists()) {
        throw new Error('This travel order was deleted by someone else. Your changes were not saved.');
      }
      const previousToNumber = String(orderSnap.data().toNumber ?? '').trim();
      if (clean.toNumber === previousToNumber) {
        tx.update(docRef, { ...clean, updatedAt: serverTimestamp() });
        return;
      }

      // TO # changed: reserve the new number and release the old one atomically.
      const newLock = await tx.get(lockRef(clean.toNumber));
      if (newLock.exists() && newLock.data().orderId !== id) {
        throw new DuplicateToNumberError([clean.toNumber]);
      }
      const oldLock = previousToNumber ? await tx.get(lockRef(previousToNumber)) : null;
      if (!newLock.exists()) {
        tx.set(lockRef(clean.toNumber), { orderId: id, ownerId: user.uid });
      }
      if (oldLock?.exists() && oldLock.data().orderId === id) {
        tx.delete(oldLock.ref);
      }
      // A typed TO # never moves the shared auto-number counter.
      tx.update(docRef, { ...clean, updatedAt: serverTimestamp() });
    }));
  } catch (error) {
    rethrowAsFirestoreError(error, OperationType.UPDATE, `${COLLECTION_PATH}/${id}`);
  }
}

/**
 * Moves an order to "Recently deleted": it disappears from every list and
 * count, but keeps its TO # and can be restored for 30 days.
 */
export async function deleteTravelOrderDoc(
  user: Actor,
  id: string,
  guard: WriteGuard = {}
): Promise<void> {
  void user;
  const docRef = doc(db, COLLECTION_PATH, id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      checkGuard(snap, guard);
      if (!snap.exists() || snap.data().deletedAt) return; // already gone
      tx.update(docRef, { deletedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    });
  } catch (error) {
    rethrowAsFirestoreError(error, OperationType.DELETE, `${COLLECTION_PATH}/${id}`);
  }
}

/** Brings an order back from "Recently deleted". */
export async function restoreTravelOrderDoc(id: string): Promise<void> {
  const docRef = doc(db, COLLECTION_PATH, id);
  try {
    await updateDoc(docRef, { deletedAt: deleteField(), updatedAt: serverTimestamp() });
  } catch (error) {
    rethrowAsFirestoreError(error, OperationType.UPDATE, `${COLLECTION_PATH}/${id}`);
  }
}

/** Number of days an order stays in "Recently deleted". */
export const DELETED_KEEP_DAYS = 30;

/**
 * Removes a deleted order for good and frees its TO # so it can be typed in
 * again manually. Auto-numbering never re-issues it.
 */
export async function purgeTravelOrderDoc(id: string): Promise<void> {
  const docRef = doc(db, COLLECTION_PATH, id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) return;
      if (!snap.data().deletedAt) {
        throw new Error('This travel order was restored by someone else, so it was not removed.');
      }
      const toNumber = String(snap.data().toNumber ?? '').trim();
      const lockSnap = toNumber ? await tx.get(lockRef(toNumber)) : null;
      if (lockSnap?.exists() && lockSnap.data().orderId === id) {
        tx.delete(lockSnap.ref);
      }
      tx.delete(docRef);
    });
  } catch (error) {
    rethrowAsFirestoreError(error, OperationType.DELETE, `${COLLECTION_PATH}/${id}`);
  }
}

/** True when a write failed only because there is no connection. */
export function isOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (code === 'unavailable') return true;
  const msg = error instanceof Error ? error.message : String(error);
  return /client is offline|"code":"unavailable"|Could not reach Cloud Firestore backend/i.test(msg);
}

/** Returns which of the given TO numbers are already reserved in the database. */
export async function findTakenToNumbers(
  toNumbers: string[],
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const unique = Array.from(new Set(toNumbers.map((n) => n.trim())));
  const taken: string[] = [];
  const CONCURRENCY = 25;
  try {
    onProgress?.(0, unique.length);
    for (let i = 0; i < unique.length; i += CONCURRENCY) {
      const slice = unique.slice(i, i + CONCURRENCY);
      const snaps = await Promise.all(slice.map((n) => getDoc(lockRef(n))));
      snaps.forEach((snap, idx) => {
        if (snap.exists()) taken.push(slice[idx]);
      });
      onProgress?.(Math.min(i + CONCURRENCY, unique.length), unique.length);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, LOCKS_PATH);
  }
  return taken;
}

export interface BulkImportResult {
  imported: number;
  /** Rows not saved because their TO # is already used in the database. */
  skippedTaken: string[];
}

export class PartialImportError extends Error {
  constructor(public readonly imported: number, public readonly total: number, cause: unknown) {
    super(
      `Import stopped after ${imported} of ${total} orders were saved. ` +
        `The saved orders are in the database; run the same import again and they will be skipped as duplicates. ` +
        `(${cause instanceof Error ? cause.message : String(cause)})`
    );
    this.name = 'PartialImportError';
  }
}

/** Where a bulk import is: checking TO numbers, then saving, then finishing up. */
export interface ImportProgress {
  stage: 'checking' | 'saving' | 'finishing';
  done: number;
  total: number;
}

export async function importTravelOrdersBulk(
  user: Actor,
  inputs: TravelOrderInput[],
  onProgress?: (progress: ImportProgress) => void
): Promise<BulkImportResult> {
  // 1. Validate every row before writing anything.
  const allRows = inputs.map(sanitizeAndValidateInput);

  // 2. Duplicates inside the file itself.
  const seen = new Set<string>();
  const dupInFile = new Set<string>();
  for (const item of allRows) {
    if (seen.has(item.toNumber)) dupInFile.add(item.toNumber);
    seen.add(item.toNumber);
  }
  if (dupInFile.size > 0) throw new DuplicateToNumberError(Array.from(dupInFile));

  // 3. Numbers already used anywhere in the database (including other users'
  //    orders not loaded yet) are skipped and reported.
  const taken = await findTakenToNumbers(allRows.map((i) => i.toNumber), (done, total) =>
    onProgress?.({ stage: 'checking', done, total })
  );
  const takenSet = new Set(taken);
  const sanitized = allRows.filter((i) => !takenSet.has(i.toNumber));

  // 4. Highest sequence per year, to move the shared counters forward.
  const maxPerYear = new Map<string, number>();
  for (const item of sanitized) {
    const parts = splitToNumber(item.toNumber);
    if (parts && parts.seq > (maxPerYear.get(parts.yy) ?? 0)) maxPerYear.set(parts.yy, parts.seq);
  }

  // 5. Write. Each order is two writes (order + TO # lock).
  const ROWS_PER_BATCH = Math.floor(BATCH_WRITE_LIMIT / 2);
  let totalImported = 0;
  onProgress?.({ stage: 'saving', done: 0, total: sanitized.length });
  for (let i = 0; i < sanitized.length; i += ROWS_PER_BATCH) {
    const chunk = sanitized.slice(i, i + ROWS_PER_BATCH);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const id = createDocId();
      batch.set(lockRef(item.toNumber), { orderId: id, ownerId: user.uid });
      batch.set(doc(db, COLLECTION_PATH, id), {
        ownerId: user.uid,
        ...item,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      totalImported += chunk.length;
      onProgress?.({ stage: 'saving', done: totalImported, total: sanitized.length });
    } catch (error) {
      if (totalImported > 0) throw new PartialImportError(totalImported, sanitized.length, error);
      handleFirestoreError(error, OperationType.WRITE, COLLECTION_PATH);
    }
  }

  // Counters are best-effort: auto-numbering also probes the locks.
  onProgress?.({ stage: 'finishing', done: totalImported, total: sanitized.length });
  for (const [yy, seq] of maxPerYear) {
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef(yy));
        const last = snap.exists() ? Number(snap.data().last) || 0 : 0;
        if (seq > last) tx.set(counterRef(yy), { last: seq });
      });
    } catch {
      // Ignore: numbering still skips taken numbers.
    }
  }

  return { imported: totalImported, skippedTaken: taken };
}

/**
 * One-time sync for orders created before TO # locks existed: reserves each
 * loaded order's TO # and moves the yearly counters past the highest number.
 * Safe to run repeatedly; it is best-effort and never throws.
 */
export async function syncToNumberReservations(user: Actor, orders: TravelOrder[]): Promise<void> {
  const storageKey = `toms_locks_synced_v1_${user.uid}`;
  let done: Set<string>;
  try {
    done = new Set<string>(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
  } catch {
    done = new Set();
  }

  const pending = orders.filter((o) => !done.has(o.id) && splitToNumber(o.toNumber.trim()));
  if (pending.length === 0) return;

  const toCreate: TravelOrder[] = [];
  const claimed = new Set<string>();
  try {
    const CONCURRENCY = 25;
    for (let i = 0; i < pending.length; i += CONCURRENCY) {
      const slice = pending.slice(i, i + CONCURRENCY);
      const snaps = await Promise.all(slice.map((o) => getDoc(lockRef(o.toNumber.trim()))));
      snaps.forEach((snap, idx) => {
        const order = slice[idx];
        const n = order.toNumber.trim();
        if (snap.exists() || claimed.has(n)) {
          done.add(order.id);
        } else {
          claimed.add(n);
          toCreate.push(order);
        }
      });
    }

    for (let i = 0; i < toCreate.length; i += BATCH_WRITE_LIMIT) {
      const chunk = toCreate.slice(i, i + BATCH_WRITE_LIMIT);
      const batch = writeBatch(db);
      for (const order of chunk) {
        batch.set(lockRef(order.toNumber.trim()), {
          orderId: order.id,
          ownerId: order.ownerId || user.uid,
        });
      }
      try {
        await batch.commit();
        chunk.forEach((o) => done.add(o.id));
      } catch {
        // Someone reserved one of these meanwhile; retry next session.
      }
    }

    // Only orders that had no reservation yet (records from before the
    // counter existed) may move the counter; typed numbers already have one.
    const maxPerYear = new Map<string, number>();
    for (const o of toCreate) {
      const parts = splitToNumber(o.toNumber.trim());
      if (parts && parts.seq > (maxPerYear.get(parts.yy) ?? 0)) maxPerYear.set(parts.yy, parts.seq);
    }
    for (const [yy, seq] of maxPerYear) {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef(yy));
        const last = snap.exists() ? Number(snap.data().last) || 0 : 0;
        if (seq > last) tx.set(counterRef(yy), { last: seq });
      });
    }
  } catch {
    // Best-effort; try again next time.
  } finally {
    try {
      localStorage.setItem(storageKey, JSON.stringify(Array.from(done)));
    } catch {
      // ignore
    }
  }
}

export function readLegacyLocalOrders(): TravelOrderInput[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((o) => o && typeof o.toNumber === 'string' && typeof o.name === 'string')
      .map((o) => ({
        toNumber: String(o.toNumber),
        entryDate: String(o.entryDate),
        name: String(o.name),
        travelStartDate: String(o.travelStartDate),
        travelEndDate: String(o.travelEndDate),
        destination: String(o.destination),
        classification: o.classification as Classification,
        status: o.status as OrderStatus,
        remarks: String(o.remarks ?? ''),
      }));
  } catch {
    return [];
  }
}

/** Keeps only the given rows in the browser's legacy store. */
export function replaceLegacyLocalOrders(rows: TravelOrderInput[]): void {
  try {
    if (rows.length === 0) localStorage.removeItem(LOCAL_STORAGE_KEY);
    else localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // Ignore storage access errors
  }
}

export function clearLegacyLocalOrders(): void {
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
