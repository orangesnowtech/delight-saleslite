import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

function adminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  return initializeApp({
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    // Without a key, Application Default Credentials (App Hosting) or the emulators are used.
    ...(serviceAccount ? { credential: cert(JSON.parse(serviceAccount)) } : {}),
  });
}

export const adminAuth = () => getAuth(adminApp());
export const db = (): Firestore => getFirestore(adminApp());

/** Product photos. Defaults to the project's Firebase Storage bucket. */
export const bucket = () =>
  getStorage(adminApp()).bucket(
    process.env.FIREBASE_STORAGE_BUCKET ||
      `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.firebasestorage.app`,
  );

const business = (bid: string) => db().collection("businesses").doc(bid);
const conversation = (bid: string, cid: string) =>
  business(bid).collection("conversations").doc(cid);

export const refs = {
  business,
  conversation,
  /** owners/{uid}: which business someone works for (owners and team members alike). */
  membership: (uid: string) => db().collection("owners").doc(uid),
  team: (bid: string) => business(bid).collection("team"),
  directives: (bid: string) => business(bid).collection("directives"),
  contacts: (bid: string) => business(bid).collection("contacts"),
  products: (bid: string) => business(bid).collection("products"),
  usage: (bid: string) => business(bid).collection("usage"),
  messages: (bid: string, cid: string) => conversation(bid, cid).collection("messages"),
  whispers: (bid: string, cid: string) => conversation(bid, cid).collection("whispers"),
};
