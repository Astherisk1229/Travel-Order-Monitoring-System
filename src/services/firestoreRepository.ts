import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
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
const LOCAL_STORAGE_KEY = 'toms_travel_orders_v1';
const ADMIN_EMAIL = 'faderesseanasther@gmail.com';

// Blueprint constraints (kept synchronized with firebase-blueprint.json & firestore.rules)
const LIMITS = {
  toNumberMin: 7,
  toNumberMax: 12,
  toNumberPattern: /^\d{2}-\d{4,}$/,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  nameMax: 120,
  destinationMax: 160,
  remarksMax: 500,
};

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

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function createDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `to_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function subscribeTravelOrders(
  user: User,
  onData: (orders: TravelOrder[]) => void,
  onError: (err: Error) => void
): () => void {
  const isStaffAdmin =
    user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL;

  const colRef = collection(db, COLLECTION_PATH);
  const q = isStaffAdmin
    ? query(colRef, limit(500))
    : query(colRef, where('ownerId', '==', user.uid), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: TravelOrder[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        return {
          id: snap.id,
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
        };
      });

      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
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

export async function createTravelOrderDoc(
  user: User,
  input: TravelOrderInput
): Promise<TravelOrder> {
  const clean = sanitizeAndValidateInput(input);
  const id = createDocId();
  const docRef = doc(db, COLLECTION_PATH, id);

  try {
    await setDoc(docRef, {
      ownerId: user.uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      id,
      ...clean,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTION_PATH}/${id}`);
  }
}

export async function updateTravelOrderStatusDoc(
  id: string,
  status: OrderStatus
): Promise<void> {
  if (!ORDER_STATUSES.includes(status)) {
    throw new Error('Invalid status.');
  }
  const docRef = doc(db, COLLECTION_PATH, id);
  try {
    await updateDoc(docRef, {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_PATH}/${id}`);
  }
}

export async function updateTravelOrderFullDoc(
  id: string,
  input: TravelOrderInput
): Promise<void> {
  const clean = sanitizeAndValidateInput(input);
  const docRef = doc(db, COLLECTION_PATH, id);
  try {
    await updateDoc(docRef, {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_PATH}/${id}`);
  }
}

export async function deleteTravelOrderDoc(id: string): Promise<void> {
  const docRef = doc(db, COLLECTION_PATH, id);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTION_PATH}/${id}`);
  }
}

export async function importTravelOrdersBulk(
  user: User,
  inputs: TravelOrderInput[]
): Promise<number> {
  const sanitized = inputs.map(sanitizeAndValidateInput);
  const CHUNK_SIZE = 400;
  let totalImported = 0;

  for (let i = 0; i < sanitized.length; i += CHUNK_SIZE) {
    const chunk = sanitized.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const id = createDocId();
      const docRef = doc(db, COLLECTION_PATH, id);
      batch.set(docRef, {
        ownerId: user.uid,
        ...item,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      totalImported += chunk.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTION_PATH);
    }
  }

  return totalImported;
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

export function clearLegacyLocalOrders(): void {
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
