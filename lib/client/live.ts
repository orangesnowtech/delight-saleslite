"use client";

import { useEffect, useState } from "react";
import {
  collection,
  doc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  type Timestamp,
} from "firebase/firestore";
import { ownerClient } from "./firebase";

export type WithId<T> = T & { id: string };
type Live<T> = { data: T | undefined; error: string | null };
type State<T> = { key: string; data?: T; error?: string };

const FAILED = "Live updates stopped. Refresh the page to reconnect.";

/** Data is tagged with its key, so switching paths never shows the previous path's data. */
function settle<T>(state: State<T> | null, key: string): Live<T> {
  if (state?.key !== key) return { data: undefined, error: null };
  return { data: state.data, error: state.error ?? null };
}

/** data: undefined while loading, null if the document doesn't exist. */
export function useLiveDoc<T>(path: string | null): Live<T | null> {
  const [state, setState] = useState<State<T | null> | null>(null);
  useEffect(() => {
    if (!path) return;
    return onSnapshot(
      doc(ownerClient().db, path),
      (snapshot) => setState({ key: path, data: (snapshot.data() as T | undefined) ?? null }),
      (error) => {
        console.error(error);
        setState({ key: path, error: FAILED });
      },
    );
  }, [path]);
  return settle(state, path ?? "");
}

/** The newest `max` documents, oldest first. */
export function useLiveList<T>(path: string | null, order: string, max: number): Live<WithId<T>[]> {
  const [state, setState] = useState<State<WithId<T>[]> | null>(null);
  const key = path ? `${path}|${order}|${max}` : "";
  useEffect(() => {
    if (!path) return;
    return onSnapshot(
      query(collection(ownerClient().db, path), orderBy(order), limitToLast(max)),
      (snapshot) =>
        setState({
          key,
          data: snapshot.docs.map((d) => ({
            ...(d.data({ serverTimestamps: "estimate" }) as T),
            id: d.id,
          })),
        }),
      (error) => {
        console.error(error);
        setState({ key, error: FAILED });
      },
    );
  }, [path, order, max, key]);
  return settle(state, key);
}

export function timeLabel(at: Timestamp): string {
  const date = at.toDate();
  const sameDay = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(
    "en-NG",
    sameDay
      ? { hour: "numeric", minute: "2-digit" }
      : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" },
  );
}
