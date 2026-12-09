"use client";

import { useCallback, useEffect, useState } from "react";
import { MAX_ORDER_LINES, MAX_ORDER_QTY, type BasketChange, type ProductCard } from "@/lib/types";

export type BasketLine = ProductCard & { qty: number };

export type Basket = {
  lines: BasketLine[];
  count: number;
  /** Of priced lines only. Shown as a guide; the server prices the real order. */
  total: number;
  unpriced: number;
  qty: (id: string) => number;
  add: (product: ProductCard) => void;
  setQty: (id: string, qty: number) => void;
  clear: () => void;
  /** Puts back lines taken out when an order was sent but then refused. */
  restore: (lines: BasketLine[]) => void;
  /** Quantities the AI set from what the customer said in the chat. */
  apply: (changes: BasketChange[]) => void;
};

const key = (bid: string) => `basket:${bid}`;

function load(bid: string): BasketLine[] {
  if (typeof window === "undefined") return [];
  try {
    const saved = JSON.parse(localStorage.getItem(key(bid)) ?? "[]");
    return Array.isArray(saved) ? saved.slice(0, MAX_ORDER_LINES) : [];
  } catch {
    return [];
  }
}

/** The customer's basket for one business, kept in this browser so a refresh doesn't empty it. */
export function useBasket(bid: string): Basket {
  const [lines, setLines] = useState<BasketLine[]>(() => load(bid));

  useEffect(() => {
    try {
      localStorage.setItem(key(bid), JSON.stringify(lines));
    } catch {
      // Private browsing or full storage: the basket still works until the page closes.
    }
  }, [bid, lines]);

  const setQty = (id: string, qty: number) =>
    setLines((current) =>
      qty <= 0
        ? current.filter((l) => l.id !== id)
        : current.map((l) => (l.id === id ? { ...l, qty: Math.min(qty, MAX_ORDER_QTY) } : l)),
    );

  // Stable, so the chat's message listener can use it without resubscribing.
  const apply = useCallback(
    (changes: BasketChange[]) =>
      setLines((current) => {
        let next = [...current];
        for (const { qty, ...product } of changes) {
          next = next.filter((l) => l.id !== product.id);
          if (qty > 0) next.push({ ...product, qty: Math.min(qty, MAX_ORDER_QTY) });
        }
        // Keep the order the customer added things in.
        next.sort(
          (a, b) =>
            (current.findIndex((l) => l.id === a.id) + 1 || 1e9) -
            (current.findIndex((l) => l.id === b.id) + 1 || 1e9),
        );
        return next.slice(0, MAX_ORDER_LINES);
      }),
    [],
  );

  return {
    lines,
    count: lines.reduce((sum, l) => sum + l.qty, 0),
    total: lines.reduce((sum, l) => sum + (l.price ?? 0) * l.qty, 0),
    unpriced: lines.filter((l) => l.price === null).length,
    qty: (id) => lines.find((l) => l.id === id)?.qty ?? 0,
    add: ({ id, name, price, imageUrl }) =>
      setLines((current) => {
        const existing = current.find((l) => l.id === id);
        if (existing) {
          return current.map((l) => (l.id === id ? { ...l, qty: Math.min(l.qty + 1, MAX_ORDER_QTY) } : l));
        }
        if (current.length >= MAX_ORDER_LINES) return current;
        return [...current, { id, name, price, imageUrl, qty: 1 }];
      }),
    setQty,
    clear: () => setLines([]),
    apply,
    restore: (saved) =>
      setLines((current) => [...saved, ...current.filter((l) => !saved.some((s) => s.id === l.id))]),
  };
}
