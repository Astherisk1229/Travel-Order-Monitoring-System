import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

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
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function friendlyFirestoreMessage(error: unknown, operationType: OperationType): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const raw = error instanceof Error ? error.message : String(error);

  if (code.includes('permission-denied') || raw.includes('insufficient permissions')) {
    return operationType === OperationType.LIST || operationType === OperationType.GET
      ? 'You do not have permission to view these travel orders. Make sure you signed in with your verified office Google account.'
      : 'You do not have permission to make this change. Make sure you signed in with your verified office Google account.';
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
  if (code.includes('unauthenticated')) {
    return 'Your sign-in has expired. Please sign out and sign in again.';
  }
  return `Something went wrong while talking to the database${code ? ` (${code.replace('firestore/', '')})` : ''}. Please try again.`;
}

/**
 * Logs full technical details (uid, email, path) to the console for
 * debugging, and throws an Error whose message is safe to show to users.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(friendlyFirestoreMessage(error, operationType));
}
