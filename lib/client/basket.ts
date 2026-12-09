"use client";

import { useEffect, useState } from "react";
import { MAX_ORDER_LINES, MAX_ORDER_QTY, type ProductCard } from "@/lib/types";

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
    restore: (saved) =>
      setLines((current) => [...saved, ...current.filter((l) => !saved.some((s) => s.id === l.id))]),
  };
}
