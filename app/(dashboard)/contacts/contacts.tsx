"use client";

import type { Timestamp } from "firebase/firestore";
import { Button, ErrorNote, Notice, PageHeader } from "@/components/ui";
import { timeLabel, useLiveList, type WithId } from "@/lib/client/live";
import { useOwner } from "@/lib/client/owner";
import { STAGE_LABEL, type Contact } from "@/lib/types";

type Row = WithId<Contact<Timestamp>>;

/** Customers type these values, so stop spreadsheets treating any of them as a formula. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function download(rows: Row[]) {
  const lines = [
    ["Name", "Phone", "Stage", "Wants", "Language", "Channel", "Last seen"],
    ...rows.map((c) => [
      c.name ?? "",
      c.phone,
      STAGE_LABEL[c.stage],
      c.interest ?? "",
      c.language ?? "",
      c.channel,
      c.lastSeenAt.toDate().toISOString(),
    ]),
  ].map((cells) => cells.map(csvCell).join(","));
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "contacts.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function Contacts() {
  const { bid } = useOwner();
  const { data, error } = useLiveList<Contact<Timestamp>>(
    `businesses/${bid}/contacts`,
    "lastSeenAt",
    1000,
  );
  const rows = [...(data ?? [])].reverse();

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-start justify-between gap-4">
        <PageHeader title="Contacts">
          Everyone who has given your AI their phone number. Yours to keep.
        </PageHeader>
        <Button variant="outline" disabled={!rows.length} onClick={() => download(rows)}>
          Download CSV
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <Notice>Loading…</Notice>}
      {data?.length === 0 && <Notice>No contacts yet.</Notice>}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-neutral-500">
              <tr>
                {["Name", "Phone", "Stage", "Wants", "Language", "Last seen"].map((heading) => (
                  <th key={heading} className="py-2 pr-4 font-semibold">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 pr-4 font-semibold">{c.name ?? "–"}</td>
                  <td className="whitespace-nowrap py-2 pr-4">
                    <a
                      className="hover:text-brand"
                      href={`https://wa.me/${c.phone.slice(1)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {c.phone}
                    </a>
                  </td>
                  <td className="py-2 pr-4">{STAGE_LABEL[c.stage]}</td>
                  <td className="py-2 pr-4">{c.interest ?? "–"}</td>
                  <td className="py-2 pr-4">{c.language ?? "–"}</td>
                  <td className="whitespace-nowrap py-2 pr-4">{timeLabel(c.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
