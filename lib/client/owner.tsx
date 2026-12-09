"use client";

import { onAuthStateChanged, type User } from "firebase/auth";
import { createContext, useContext, useEffect, useState } from "react";
import { withDefaults, type Business, type ConversationAction } from "@/lib/types";
import { apiFetch, ownerClient } from "./firebase";
import { useLiveDoc } from "./live";

/** undefined while Firebase restores the session, null when signed out. */
export function useUser(): User | null | undefined {
  const [user, setUser] = useState<User | null>();
  useEffect(() => onAuthStateChanged(ownerClient().auth, setUser), []);
  return user;
}

type Owner = { bid: string; business: Business; email: string | null };
const OwnerContext = createContext<Owner | null>(null);
export const OwnerProvider = OwnerContext.Provider;

export function useOwner(): Owner {
  const owner = useContext(OwnerContext);
  if (!owner) throw new Error("useOwner must be used inside the dashboard");
  return owner;
}

export function useBusiness(user: User | null | undefined) {
  const owner = useLiveDoc<{ businessId: string }>(user ? `owners/${user.uid}` : null);
  const bid = owner.data?.businessId ?? null;
  const business = useLiveDoc<Business>(bid ? `businesses/${bid}` : null);
  return {
    bid,
    // Older businesses don't store newer fields; fill in their defaults.
    business: business.data ? withDefaults(business.data) : null,
    /** Signed in, but hasn't created a business yet. */
    isNew: owner.data === null,
    error: owner.error ?? business.error,
  };
}

export const ownerApi = <T = { ok: true },>(method: string, path: string, json?: unknown) =>
  apiFetch<T>(ownerClient().auth, path, { method, json });

export const act = (bid: string, cid: string, action: ConversationAction) =>
  ownerApi("POST", `/api/businesses/${bid}/conversations/${cid}`, action);
