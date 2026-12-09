"use client";

import Image from "next/image";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AddButton } from "@/components/product-cards";
import type { Basket } from "@/lib/client/basket";
import { apiFetch, errorText, visitorClient } from "@/lib/client/firebase";
import { formatPrice } from "@/lib/money";
import type { MenuItem, Order } from "@/lib/types";

const OTHER = "Other";

/** Menu and basket buttons, just above where the customer types. */
export function BasketBar({
  basket,
  order,
  onMenu,
  onBasket,
  onOrder,
}: {
  basket: Basket;
  /** The order the customer already sent, if it's still open. */
  order: Order | null;
  onMenu: () => void;
  onBasket: () => void;
  onOrder: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onMenu}
        className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold"
      >
        Menu
      </button>
      {order && (
        <button
          type="button"
          onClick={onOrder}
          className="rounded-full border border-green-600 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-900"
        >
          Your order · {formatPrice(order.total)}
          {order.unpriced ? "+" : ""}
        </button>
      )}
      {basket.count > 0 && (
        <button
          type="button"
          onClick={onBasket}
          className="ml-auto rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white"
        >
          🛒 Basket ({basket.count}) · {formatPrice(basket.total)}
          {basket.unpriced ? "+" : ""}
        </button>
      )}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[85dvh] w-full max-w-2xl flex-col rounded-t-2xl bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="text-sm font-semibold text-neutral-600">
            Close
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

/** Everything in stock, by category, so customers can browse without asking. */
export function MenuSheet({
  bid,
  basket,
  onClose,
  onBasket,
}: {
  bid: string;
  basket: Basket;
  onClose: () => void;
  onBasket: () => void;
}) {
  const [items, setItems] = useState<MenuItem[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    apiFetch<{ items: MenuItem[] }>(visitorClient().auth, `/api/chat/${encodeURIComponent(bid)}/menu`, {
      method: "GET",
    })
      .then(({ items }) => setItems(items))
      .catch((cause) => setError(errorText(cause)));
  }, [bid]);

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const shown = (items ?? []).filter(
      (i) => !term || `${i.name} ${i.category} ${i.details}`.toLowerCase().includes(term),
    );
    const byCategory = new Map<string, MenuItem[]>();
    for (const item of shown) {
      // "Pastries" and "PASTRIES" are one section.
      const label =
        [...byCategory.keys()].find((k) => k.toLowerCase() === item.category.toLowerCase()) ||
        item.category ||
        OTHER;
      byCategory.set(label, [...(byCategory.get(label) ?? []), item]);
    }
    return [...byCategory.entries()].sort(([a], [b]) =>
      a === OTHER ? 1 : b === OTHER ? -1 : a.localeCompare(b),
    );
  }, [items, search]);

  return (
    <Sheet title="Menu" onClose={onClose}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {error && <p className="text-sm text-red-700">{error}</p>}
        {!items && !error && <p className="text-sm text-neutral-500">Loading…</p>}
        {items?.length === 0 && (
          <p className="text-sm text-neutral-500">Nothing listed yet. Ask us what&apos;s available.</p>
        )}
        {items && items.length > 12 && (
          <input
            type="search"
            aria-label="Search the menu"
            placeholder="Search"
            className="w-full rounded-full border border-neutral-300 px-4 py-2 text-base"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        {groups.map(([category, list]) => (
          <section key={category} className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-500">{category}</h3>
            <ul className="divide-y divide-line">
              {list.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2">
                  {item.imageUrl && (
                    <span className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-panel">
                      <Image src={item.imageUrl} alt={item.name} fill sizes="56px" className="object-cover" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{item.name}</span>
                    <span className="block text-sm">{formatPrice(item.price)}</span>
                    {item.details && (
                      <span className="line-clamp-1 block text-xs text-neutral-500">{item.details}</span>
                    )}
                  </span>
                  <span className="w-24 shrink-0">
                    <AddButton product={item} basket={basket} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {basket.count > 0 && (
        <footer className="border-t border-line p-3">
          <button
            type="button"
            onClick={onBasket}
            className="w-full rounded-full bg-brand py-2.5 text-sm font-semibold text-white"
          >
            View basket ({basket.count}) · {formatPrice(basket.total)}
            {basket.unpriced ? "+" : ""}
          </button>
        </footer>
      )}
    </Sheet>
  );
}

/** Change quantities, then send the whole basket into the chat as an order. */
export function BasketSheet({
  basket,
  adding,
  error,
  onClose,
  onMenu,
  onSend,
}: {
  basket: Basket;
  /** An order was already sent: this basket gets added to it. */
  adding: boolean;
  error: string;
  onClose: () => void;
  onMenu: () => void;
  onSend: () => void;
}) {
  return (
    <Sheet title={adding ? "Add to your order" : "Your basket"} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {basket.lines.length === 0 ? (
          <p className="text-sm text-neutral-500">Your basket is empty.</p>
        ) : (
          <ul className="divide-y divide-line">
            {basket.lines.map((line) => (
              <li key={line.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{line.name}</span>
                  <span className="block text-xs text-neutral-600">
                    {line.price === null
                      ? "Price on request"
                      : `${formatPrice(line.price)} each · ${formatPrice(line.price * line.qty)}`}
                  </span>
                </span>
                <span className="w-24 shrink-0">
                  <AddButton product={line} basket={basket} />
                </span>
                <button
                  type="button"
                  className="text-xs text-neutral-500 underline"
                  onClick={() => basket.setQty(line.id, 0)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <footer className="space-y-2 border-t border-line p-3">
        {basket.lines.length > 0 && (
          <p className="flex justify-between text-sm font-bold">
            <span>Total</span>
            <span>{formatPrice(basket.total)}</span>
          </p>
        )}
        {basket.unpriced > 0 && (
          <p className="text-xs text-neutral-600">
            Plus {basket.unpriced} item{basket.unpriced === 1 ? "" : "s"} priced on request. We&apos;ll
            confirm the price.
          </p>
        )}
        <p className="text-xs text-neutral-500">Delivery, if any, is added when we confirm your order.</p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onMenu}
            className="flex-1 rounded-full border border-line py-2.5 text-sm font-semibold"
          >
            Add more
          </button>
          <button
            type="button"
            onClick={onSend}
            disabled={basket.lines.length === 0}
            className="flex-1 rounded-full bg-brand py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {adding ? "Add to my order" : "Send order"}
          </button>
        </div>
      </footer>
    </Sheet>
  );
}

/** The order already sent: what's in it, add more, or cancel it. */
export function OrderSheet({
  order,
  error,
  onClose,
  onAdd,
  onCancel,
}: {
  order: Order;
  error: string;
  onClose: () => void;
  onAdd: () => void;
  onCancel: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Sheet title="Your order" onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <ul className="divide-y divide-line">
          {order.lines.map((line) => (
            <li key={line.productId} className="flex justify-between gap-3 py-2 text-sm">
              <span>
                {line.qty} × {line.name}
              </span>
              <span className="shrink-0 text-neutral-600">
                {line.price === null ? "Price on request" : formatPrice(line.price * line.qty)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <footer className="space-y-2 border-t border-line p-3">
        <p className="flex justify-between text-sm font-bold">
          <span>Total</span>
          <span>
            {formatPrice(order.total)}
            {order.unpriced ? " + items on request" : ""}
          </span>
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {confirming ? (
          <div className="space-y-2 rounded-lg bg-red-50 p-3">
            <p className="text-sm text-red-900">
              Cancel this order? If you&apos;ve already paid, our team will contact you about a refund.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="flex-1 rounded-full border border-line bg-white py-2 text-sm font-semibold"
              >
                Keep my order
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 rounded-full bg-red-700 py-2 text-sm font-semibold text-white"
              >
                Yes, cancel it
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="flex-1 rounded-full border border-line py-2.5 text-sm font-semibold"
            >
              Cancel order
            </button>
            <button
              type="button"
              onClick={onAdd}
              className="flex-1 rounded-full bg-brand py-2.5 text-sm font-semibold text-white"
            >
              Add items
            </button>
          </div>
        )}
      </footer>
    </Sheet>
  );
}
