"use client";

import { useState } from "react";
import { Button, ErrorNote, Field, inputClass } from "@/components/ui";
import { apiFetch, errorText, ownerClient } from "@/lib/client/firebase";
import {
  MAX_LOCATIONS,
  NIGERIAN_STATES,
  type BankAccount,
  type ExtractedLocation,
  type Location,
} from "@/lib/types";

const sameAddress = (a: string, b: string) =>
  a.replace(/\W/g, "").toLowerCase() === b.replace(/\W/g, "").toLowerCase();

/** Adds read locations to the list, skipping any already there (same address). */
export function mergeLocations(current: Location[], found: ExtractedLocation[]) {
  const next = [...current];
  let added = 0;
  for (const item of found) {
    if (next.some((l) => sameAddress(l.address, item.address))) continue;
    next.push({
      id: crypto.randomUUID(),
      name: item.name,
      // No recognisable state: the owner picks one (saving checks it).
      state: item.state ?? ("" as Location["state"]),
      address: item.address,
      phones: item.phones,
      email: item.email,
    });
    added++;
  }
  return { locations: next.slice(0, MAX_LOCATIONS), added };
}

export function BankAccounts({
  accounts,
  onChange,
}: {
  accounts: BankAccount[];
  onChange: (accounts: BankAccount[]) => void;
}) {
  const set = (i: number, change: Partial<BankAccount>) =>
    onChange(accounts.map((a, j) => (j === i ? { ...a, ...change } : a)));
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Bank accounts</h2>
        <p className="text-sm text-neutral-600">
          When a customer is ready to pay, your AI shows these as a card they can copy from. It never
          types the numbers itself, so they can&apos;t come out wrong.
        </p>
      </div>
      {accounts.map((account, i) => (
        <fieldset key={i} className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-3">
          <legend className="sr-only">Account {i + 1}</legend>
          <Field label="Bank">
            <input
              maxLength={60}
              placeholder="Moniepoint"
              className={inputClass}
              value={account.bank}
              onChange={(e) => set(i, { bank: e.target.value })}
            />
          </Field>
          <Field label="Account name">
            <input
              maxLength={100}
              placeholder="IHP Delight Plus"
              className={inputClass}
              value={account.accountName}
              onChange={(e) => set(i, { accountName: e.target.value })}
            />
          </Field>
          <Field label="Account number">
            <input
              inputMode="numeric"
              maxLength={10}
              placeholder="0123456789"
              className={`${inputClass} font-mono`}
              value={account.accountNumber}
              onChange={(e) => set(i, { accountNumber: e.target.value.replace(/\D/g, "") })}
            />
          </Field>
          <div className="sm:col-span-3">
            <Button variant="ghost" onClick={() => onChange(accounts.filter((_, j) => j !== i))}>
              Remove
            </Button>
          </div>
        </fieldset>
      ))}
      {accounts.length < 3 && (
        <Button
          variant="outline"
          onClick={() => onChange([...accounts, { bank: "", accountName: "", accountNumber: "" }])}
        >
          Add bank account
        </Button>
      )}
    </section>
  );
}

export function Locations({
  bid,
  locations,
  onChange,
}: {
  bid: string;
  locations: Location[];
  onChange: (locations: Location[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const set = (id: string, change: Partial<Location>) =>
    onChange(locations.map((l) => (l.id === id ? { ...l, ...change } : l)));

  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    setNote("");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const { locations: found } = await apiFetch<{ locations: ExtractedLocation[] }>(
        ownerClient().auth,
        `/api/businesses/${bid}/locations/import`,
        { method: "POST", form },
      );
      const { locations: next, added } = mergeLocations(locations, found);
      onChange(next);
      setNote(
        found.length
          ? `Found ${found.length} location${found.length === 1 ? "" : "s"} in ${file.name}; added ${added} new. Check them, then press Save.`
          : `We couldn't find any addresses in ${file.name}.`,
      );
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Store locations</h2>
        <p className="text-sm text-neutral-600">
          Shops, branches or pickup points. Your AI uses these to tell customers where to find you
          and who to call.
        </p>
      </div>
      <label
        className={`inline-block cursor-pointer rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold hover:bg-panel ${busy ? "pointer-events-none opacity-50" : ""}`}
      >
        {busy ? "Reading your file…" : "Upload a list of locations"}
        <input
          type="file"
          className="sr-only"
          disabled={busy}
          accept=".pdf,.doc,.docx,.odt,.xls,.xlsx,.csv,.txt,.md,image/*"
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <ErrorNote>{error}</ErrorNote>
      {note && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {note}
        </p>
      )}
      {locations.map((location) => (
        <fieldset key={location.id} className="space-y-3 rounded-xl border border-line p-4">
          <legend className="sr-only">{location.name || location.address || "New location"}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Branch name" hint="Optional, e.g. Magboro kitchen.">
              <input
                maxLength={80}
                className={inputClass}
                value={location.name}
                onChange={(e) => set(location.id, { name: e.target.value })}
              />
            </Field>
            <Field label="State">
              <select
                className={inputClass}
                value={location.state}
                onChange={(e) => set(location.id, { state: e.target.value as Location["state"] })}
              >
                <option value="" disabled>
                  Choose a state
                </option>
                {NIGERIAN_STATES.map((state) => (
                  <option key={state} value={state}>
                    {state}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Address">
            <textarea
              rows={2}
              maxLength={300}
              className={inputClass}
              value={location.address}
              onChange={(e) => set(location.id, { address: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Phone numbers" hint="Up to 3, separated by commas.">
              <PhonesInput
                phones={location.phones}
                onChange={(phones) => set(location.id, { phones })}
              />
            </Field>
            <Field label="Email" hint="Optional.">
              <input
                type="email"
                maxLength={120}
                className={inputClass}
                value={location.email}
                onChange={(e) => set(location.id, { email: e.target.value.trim() })}
              />
            </Field>
          </div>
          <Button
            variant="ghost"
            onClick={() => onChange(locations.filter((l) => l.id !== location.id))}
          >
            Remove
          </Button>
        </fieldset>
      ))}
      {locations.length < MAX_LOCATIONS && (
        <Button
          variant="outline"
          onClick={() =>
            onChange([
              ...locations,
              {
                id: crypto.randomUUID(),
                name: "",
                state: "" as Location["state"],
                address: "",
                phones: [],
                email: "",
              },
            ])
          }
        >
          Add location
        </Button>
      )}
    </section>
  );
}

/** Typed as free text so commas and spaces feel natural; stored as a clean list. */
function PhonesInput({ phones, onChange }: { phones: string[]; onChange: (p: string[]) => void }) {
  const [text, setText] = useState(phones.join(", "));
  return (
    <input
      inputMode="tel"
      maxLength={100}
      placeholder="0802 123 4567, 0903 456 7890"
      className={inputClass}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(
          e.target.value
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean)
            .slice(0, 3),
        );
      }}
    />
  );
}
