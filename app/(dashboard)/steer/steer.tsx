"use client";

import type { Timestamp } from "firebase/firestore";
import { useState, type FormEvent } from "react";
import { Button, ErrorNote, inputClass, Notice, PageHeader } from "@/components/ui";
import { errorText } from "@/lib/client/firebase";
import { timeLabel, useLiveList } from "@/lib/client/live";
import { ownerApi, useOwner } from "@/lib/client/owner";
import type { Directive } from "@/lib/types";

export function Steer() {
  const { bid } = useOwner();
  const url = `/api/businesses/${bid}/directives`;
  // The AI reads the same newest 50, so what's listed here is exactly what it follows.
  const { data, error: liveError } = useLiveList<Directive<Timestamp>>(
    `businesses/${bid}/directives`,
    "createdAt",
    50,
  );
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    run(async () => {
      await ownerApi("POST", url, { text });
      setText("");
    });
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6">
      <PageHeader title="Steer your AI">
        Tell it what to do in plain words. It follows these with every customer from its next reply.
      </PageHeader>
      <form onSubmit={add} className="flex gap-2">
        <input
          aria-label="New instruction"
          required
          maxLength={1000}
          className={inputClass}
          placeholder="We're out of the 128GB, stop offering it"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" disabled={busy || !text.trim()}>
          Add
        </Button>
      </form>
      <ErrorNote>{error || liveError}</ErrorNote>
      {data?.length === 0 && <Notice>No instructions yet.</Notice>}
      <ul className="divide-y divide-line">
        {[...(data ?? [])].reverse().map((directive) => (
          <li key={directive.id} className="flex items-start gap-4 py-3">
            <div className="flex-1">
              <p className="break-words text-sm">{directive.text}</p>
              <p className="text-xs text-neutral-500">
                {timeLabel(directive.createdAt)}
                {directive.by && ` · added by ${directive.by.name}`}
              </p>
            </div>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => run(() => ownerApi("DELETE", url, { id: directive.id }))}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
    </main>
  );
}
