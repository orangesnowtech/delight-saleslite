"use client";

import type { Timestamp } from "firebase/firestore";
import { useMemo, useState } from "react";
import { Button, ErrorNote } from "@/components/ui";
import { errorText } from "@/lib/client/firebase";
import type { WithId } from "@/lib/client/live";
import { ownerApi } from "@/lib/client/owner";
import { formatPrice } from "@/lib/money";
import type { ExtractedProduct, Product } from "@/lib/types";

type Stored = WithId<Product<Timestamp>>;
type Row = { item: ExtractedProduct; match: Stored | undefined; change: string[] };

const key = (name: string) => name.trim().toLowerCase();

/** What would change if this item replaced the stored product. */
function differences(item: ExtractedProduct, stored: Stored): string[] {
  const change: string[] = [];
  if (item.price !== stored.price) {
    change.push(`price ${formatPrice(stored.price)} → ${formatPrice(item.price)}`);
  }
  if (item.category && item.category !== stored.category) change.push(`category → ${item.category}`);
  if (item.details && item.details !== stored.details) change.push("details");
  if (item.available !== stored.available) change.push(item.available ? "back in stock" : "out of stock");
  return change;
}

function buildRows(found: ExtractedProduct[], existing: Stored[]): Row[] {
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const item of found) {
    if (seen.has(key(item.name))) continue;
    seen.add(key(item.name));
    const match = existing.find((p) => key(p.name) === key(item.name));
    rows.push({ item, match, change: match ? differences(item, match) : [] });
  }
  return rows;
}

/**
 * Products found in an uploaded file, for the owner to tick before anything is saved.
 * Items matching an existing product by name update it (keeping its photo); others are added.
 */
export function ProductReview({
  bid,
  found,
  existing,
  source,
  onDone,
}: {
  bid: string;
  found: ExtractedProduct[];
  existing: Stored[];
  source: string;
  onDone: (message: string) => void;
}) {
  // Recomputed as the live product list arrives or changes, so matching never uses a stale list.
  const rows = useMemo(() => buildRows(found, existing), [found, existing]);
  // Only the owner's own ticks are stored; everything else follows the default for its row.
  const [ticks, setTicks] = useState<Map<string, boolean>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isPicked = (row: Row) =>
    ticks.get(key(row.item.name)) ?? (!row.match || row.change.length > 0);
  const picked = rows.filter(isPicked);
  const toggle = (row: Row) =>
    setTicks((current) => new Map(current).set(key(row.item.name), !isPicked(row)));

  async function save() {
    setBusy(true);
    setError("");
    try {
      const items = picked.map(({ item, match }) => {
        // Keep stored text the file didn't mention rather than blanking it.
        return match
          ? {
              ...item,
              id: match.id,
              name: match.name,
              category: item.category || match.category,
              details: item.details || match.details,
            }
          : item;
      });
      const { added, updated } = await ownerApi<{ added: number; updated: number }>(
        "POST",
        `/api/businesses/${bid}/products/batch`,
        { items },
      );
      const parts = [added && `added ${added}`, updated && `updated ${updated}`].filter(Boolean);
      onDone(`Products ${parts.join(" and ")} from ${source}.`);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  const fresh = rows.filter((r) => !r.match).length;
  const changed = rows.filter((r) => r.match && r.change.length).length;

  return (
    <section className="space-y-3 rounded-xl border border-line bg-white p-4">
      <div>
        <h2 className="font-bold">
          Found {rows.length} product{rows.length === 1 ? "" : "s"} in {source}
        </h2>
        <p className="text-sm text-neutral-600">
          {fresh} new, {changed} with changes. Untick anything you don&apos;t want. You can edit
          prices and add photos after saving.
        </p>
      </div>
      <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto rounded-lg border border-line">
        {rows.map((row) => {
          const { item, match, change } = row;
          return (
          <li key={key(item.name)}>
            <label className="flex cursor-pointer items-start gap-3 p-3 hover:bg-panel">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-brand"
                checked={isPicked(row)}
                onChange={() => toggle(row)}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold">{item.name}</span>
                  <span className="text-sm">{formatPrice(item.price)}</span>
                </span>
                <span className="block text-xs text-neutral-600">
                  {[item.category, item.details].filter(Boolean).join(" · ")}
                  {!item.available && " · out of stock"}
                </span>
                <span
                  className={`mt-1 inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${
                    !match
                      ? "bg-green-50 text-green-800"
                      : change.length
                        ? "bg-amber-50 text-amber-900"
                        : "bg-panel text-neutral-500"
                  }`}
                >
                  {!match ? "New" : change.length ? `Updates: ${change.join(", ")}` : "No change"}
                </span>
              </span>
            </label>
          </li>
          );
        })}
      </ul>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={busy || picked.length === 0}>
          {busy ? "Saving…" : `Save ${picked.length} product${picked.length === 1 ? "" : "s"}`}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => onDone("")}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
