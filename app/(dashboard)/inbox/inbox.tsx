"use client";

import type { Timestamp } from "firebase/firestore";
import Link from "next/link";
import { useState } from "react";
import { ErrorNote, Notice } from "@/components/ui";
import { act, useOwner } from "@/lib/client/owner";
import { timeLabel, useLiveList, type WithId } from "@/lib/client/live";
import { STAGE_LABEL, type Conversation, type Stage } from "@/lib/types";
import { Thread } from "./thread";

type Item = WithId<Conversation<Timestamp>>;

const FILTERS = {
  all: "All",
  attention: "Needs you",
  buyers: "Buyers",
  human: "Taken over",
} as const;
type Filter = keyof typeof FILTERS;

const matches: Record<Filter, (c: Item) => boolean> = {
  all: () => true,
  attention: (c) => c.attention !== null,
  buyers: (c) => c.lead.stage !== "browsing",
  human: (c) => c.mode === "human",
};

const STAGE_STYLE: Record<Stage, string> = {
  browsing: "bg-neutral-100 text-neutral-600",
  interested: "bg-amber-100 text-amber-900",
  ready_to_buy: "bg-green-100 text-green-900",
};

export function Inbox() {
  const { bid, business, role } = useOwner();
  const { data, error } = useLiveList<Conversation<Timestamp>>(
    `businesses/${bid}/conversations`,
    "lastMessageAt",
    100,
  );
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const conversations = data ? [...data].reverse() : undefined;
  const selected = conversations?.find((c) => c.id === selectedId);
  const visible = conversations?.filter(matches[filter]) ?? [];

  return (
    <div className="flex h-full">
      <aside
        className={`${selected ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line md:w-80`}
      >
        {!business.assistantOn && (
          <Link href="/setup" className="bg-brand px-4 py-2 text-sm font-semibold text-white">
            Your AI is off and isn&apos;t replying.{" "}
            {role === "owner" ? "Fill in Setup and switch it on." : "Reply to customers yourself, or ask the owner to switch it on."}
          </Link>
        )}
        <div className="flex gap-1 overflow-x-auto border-b border-line p-2">
          {(Object.keys(FILTERS) as Filter[]).map((key) => {
            const count = key === "attention" ? conversations?.filter(matches.attention).length : 0;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                  filter === key ? "bg-ink text-white" : "hover:bg-panel"
                }`}
              >
                {FILTERS[key]}
                {count ? ` (${count})` : ""}
              </button>
            );
          })}
        </div>
        <ErrorNote>{error}</ErrorNote>
        {!data && !error && <Notice>Loading…</Notice>}
        {data && !visible.length && (
          <Notice>
            {data.length ? "Nothing here." : "No chats yet. Share your chat link from Install."}
          </Notice>
        )}
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {visible.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(c.id);
                  if (c.unread) act(bid, c.id, { action: "read" }).catch(console.error);
                }}
                className={`w-full border-b border-line px-4 py-3 text-left hover:bg-panel ${
                  c.id === selectedId ? "bg-panel" : ""
                }`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{displayName(c)}</span>
                  <span className="shrink-0 text-xs text-neutral-500">
                    {timeLabel(c.lastMessageAt)}
                  </span>
                </span>
                <span className="mt-0.5 flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-neutral-600">
                    {c.lastAuthor === "ai" ? "AI: " : c.lastAuthor === "owner" ? "Team: " : ""}
                    {c.lastText}
                  </span>
                  {c.unread > 0 && c.id !== selectedId && (
                    <span className="rounded-full bg-brand px-2 text-xs font-bold text-white">
                      {c.unread}
                    </span>
                  )}
                </span>
                <span className="mt-1.5 flex flex-wrap gap-1 text-xs font-semibold">
                  <span className={`rounded px-1.5 py-0.5 ${STAGE_STYLE[c.lead.stage]}`}>
                    {STAGE_LABEL[c.lead.stage]}
                  </span>
                  {c.attention && (
                    <span className="rounded bg-brand px-1.5 py-0.5 text-white">
                      {c.attention.reason === "payment" ? "Check payment" : "Needs you"}
                    </span>
                  )}
                  {c.mode === "human" && (
                    <span className="rounded bg-ink px-1.5 py-0.5 text-white">Team on it</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {selected ? (
        <Thread
          key={selected.id}
          conversation={selected}
          name={displayName(selected)}
          onBack={() => setSelectedId(null)}
        />
      ) : (
        <div className="hidden flex-1 items-center justify-center md:flex">
          <Notice>Pick a chat to watch your AI work.</Notice>
        </div>
      )}
    </div>
  );
}

function displayName(c: Item): string {
  return c.lead.name ?? c.lead.phone ?? `Web visitor ${c.id.slice(-4)}`;
}
