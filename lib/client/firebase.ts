import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";

type Client = { auth: Auth; db: Firestore };
const clients = new Map<string, Client>();

/** Call from effects and event handlers only: Firebase Auth needs a browser. */
function client(name: string): Client {
  const existing = clients.get(name);
  if (existing) return existing;

  const emulated = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1";
  const app =
    getApps().find((a) => a.name === name) ??
    initializeApp(
      {
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
        authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
      },
      name,
    );
  const created = { auth: getAuth(app), db: getFirestore(app) };
  if (emulated) {
    connectAuthEmulator(created.auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(created.db, "127.0.0.1", 8080);
  }
  clients.set(name, created);
  return created;
}

/**
 * Owners and chat visitors use separate Firebase apps, so an owner testing their own chat link
 * in the same browser isn't signed out of the dashboard by the visitor's anonymous sign-in.
 */
export const ownerClient = () => client("owner");
export const visitorClient = () => client("visitor");

export async function apiFetch<T = { ok: true }>(
  auth: Auth,
  path: string,
  init: { method: string; json?: unknown; form?: FormData },
): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(init.json !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
    });
  } catch {
    throw new Error("No connection. Check your internet and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "Something went wrong. Please try again.");
  return data as T;
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";
