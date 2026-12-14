import { initializeApp } from 'firebase/app';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
// Keep a copy of the orders on this device (IndexedDB) so the lists, calendar
// and summary still load without internet. Shared by all open tabs.
export const db = initializeFirestore(
  app,
  { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) },
  firebaseConfig.firestoreDatabaseId
);

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof navigator === 'undefined' || navigator.onLine) void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

function friendlyFirestoreMessage(error: unknown, operationType: OperationType): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const raw = error instanceof Error ? error.message : String(error);

  if (code.includes('permission-denied') || raw.includes('insufficient permissions')) {
    return operationType === OperationType.LIST || operationType === OperationType.GET
      ? 'The database refused to show the travel orders. Check that the latest Firestore rules are published in the Firebase console.'
      : 'The database refused this change. Check that the latest Firestore rules are published in the Firebase console.';
  }
  if (code.includes('resource-exhausted') || raw.includes('Quota exceeded')) {
    return 'Daily Firestore free-tier quota exceeded. Quota resets at midnight Pacific.';
  }
  if (code.includes('unavailable') || raw.includes('offline')) {
    return 'Cannot reach the database right now. Check your internet connection and try again.';
  }
  if (code.includes('deadline-exceeded')) {
    return 'The database took too long to respond. Please try again.';
  }
  if (code.includes('aborted') || code.includes('failed-precondition')) {
    return 'Someone else changed this data at the same time. Please try again.';
  }
  return `Something went wrong while talking to the database${code ? ` (${code.replace('firestore/', '')})` : ''}. Please try again.`;
}

/**
 * Logs full technical details (operation, path) to the console for
 * debugging, and throws an Error whose message is safe to show to users.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(friendlyFirestoreMessage(error, operationType));
}
