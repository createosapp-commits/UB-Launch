import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

function resolveAuthDomain(configuredAuthDomain?: string): string | undefined {
  if (typeof window === "undefined") {
    return configuredAuthDomain;
  }
  const host = String(window.location.hostname || "").toLowerCase();
  if (host === "www.urbandash.app" || host === "urbandash.app") {
    return host;
  }
  // In preview/local origins, apex urbandash.app responds with a Vercel 308 redirect
  // to www.urbandash.app, which breaks gapi.iframes origin checks on /__/auth/iframe.
  if (configuredAuthDomain === "urbandash.app") {
    return "www.urbandash.app";
  }
  return configuredAuthDomain;
}

const resolvedFirebaseConfig = {
  ...firebaseConfig,
  authDomain: resolveAuthDomain((firebaseConfig as any).authDomain)
};

const app = getApps().length > 0 ? getApp() : initializeApp(resolvedFirebaseConfig);

// CRITICAL: Initialize Firestore passing the specific databaseId from config.
// Force long-polling so WebChannel streams do not stall in sandboxed iframes/proxies.
const databaseId = (firebaseConfig as any).firestoreDatabaseId;
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      databaseId
    );
  } catch {
    return getFirestore(app, databaseId);
  }
})();
export const auth = getAuth(app);
export const storage = getStorage(app);

// Connection test on application boot as required by skill
export async function testFirebaseConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
      return false;
    }
    // Permissions error or missing doc still means connected to Firestore server
    return true;
  }
}

testFirebaseConnection().catch(() => {});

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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
