"use client";

import type { Timestamp } from "firebase/firestore";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AttachmentView } from "@/components/attachment-view";
import { PaymentCard } from "@/components/payment-card";
import { ProductCards } from "@/components/product-cards";
import { formatPrice } from "@/lib/money";
import { Button, ErrorNote, inputClass } from "@/components/ui";
import { errorText, ownerClient } from "@/lib/client/firebase";
import { timeLabel, useLiveList, type WithId } from "@/lib/client/live";
import { act, useOwner } from "@/lib/client/owner";
import {
  can,
  STAGE_LABEL,
  type Conversation,
  type ConversationAction,
  type Message,
  type ReceiptReading,
  type Sender,
  type Whisper,
} from "@/lib/types";

type Entry =
  | ({ kind: "message" } & WithId<Message<Timestamp>>)
  | ({ kind: "whisper" } & WithId<Whisper<Timestamp>>);

export function Thread({
  conversation,
  name,
  onBack,
}: {
  conversation: WithId<Conversation<Timestamp>>;
  name: string;
  onBack: () => void;
}) {
  const { bid, business, uid, role } = useOwner();
  // Older messages have no sender; they can only have come from the owner.
  const who = (by: Sender | undefined) =>
    by ? (by.uid === uid ? "You" : by.name) : role === "owner" ? "You" : "Owner";
  const path = `businesses/${bid}/conversations/${conversation.id}`;
  const messages = useLiveList<Message<Timestamp>>(`${path}/messages`, "createdAt", 200);
  const whispers = useLiveList<Whisper<Timestamp>>(`${path}/whispers`, "createdAt", 100);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  const entries: Entry[] = [
    ...(messages.data ?? []).map((m) => ({ kind: "message" as const, ...m })),
    ...(whispers.data ?? []).map((w) => ({ kind: "whisper" as const, ...w })),
  ].sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());

  const { mode, lead, attention } = conversation;
  const human = mode === "human";
  const thinking = !human && conversation.aiThinkingAt !== null;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [entries.length, thinking]);

  // Keep the unread badge clear while this chat is on screen.
  useEffect(() => {
    if (conversation.unread) act(bid, conversation.id, { action: "read" }).catch(console.error);
  }, [bid, conversation.id, conversation.unread]);

  async function run(action: ConversationAction): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      await act(bid, conversation.id, action);
      return true;
    } catch (cause) {
      setError(errorText(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const details = [
    ["Phone", lead.phone],
    ["Stage", STAGE_LABEL[lead.stage]],
    ["Wants", lead.interest],
    ["Language", lead.language],
    ["Summary", lead.summary],
  ];

  return (
    <div className="flex min-w-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col" aria-label={`Chat with ${name}`}>
        <header className="flex items-center gap-3 border-b border-line px-4 py-2">
          <button type="button" className="text-sm font-semibold md:hidden" onClick={onBack}>
            ← Back
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-bold">{name}</h1>
            <p className="truncate text-xs text-neutral-500">
              {human ? "Your team has this chat. The AI is paused." : "The AI has this chat."}
            </p>
          </div>
          {human ? (
            <Button variant="outline" onClick={() => run({ action: "handback" })} disabled={busy}>
              Hand back to AI
            </Button>
          ) : (
            // Never disabled by a whisper in flight: taking over must always be possible.
            <Button variant="dark" onClick={() => run({ action: "takeover" })}>
              Take over
            </Button>
          )}
        </header>

        {attention && (
          <div className="flex items-start gap-3 bg-brand px-4 py-2 text-sm text-white">
            <p className="flex-1">
              <strong>{attention.reason === "payment" ? "Check payment:" : "Needs you:"}</strong>{" "}
              {attention.detail}
            </p>
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => run({ action: "dismiss" })}
            >
              {attention.reason === "payment" ? "Payment checked" : "Dismiss"}
            </button>
          </div>
        )}
        {conversation.paymentChecked && attention?.reason !== "payment" && (
          <p className="bg-green-50 px-4 py-2 text-sm text-green-900">
            <strong>✓ Payment checked by {who(conversation.paymentChecked.by)}</strong>
            {conversation.paymentChecked.at && ` · ${timeLabel(conversation.paymentChecked.at)}`}
            {receiptSummary(conversation.paymentChecked.detail)}
          </p>
        )}

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-panel p-4" aria-live="polite">
          <ErrorNote>{messages.error ?? whispers.error}</ErrorNote>
          {entries.map((entry) => (
            <Bubble key={entry.id} entry={entry} who={who} filesPath={`/api/businesses/${bid}/conversations/${conversation.id}/files`} />
          ))}
          {thinking && <p className="text-right text-xs text-neutral-500">AI is replying…</p>}
          <div ref={bottom} />
        </div>

        <div className="space-y-2 border-t border-line p-3">
          <ErrorNote>{error}</ErrorNote>
          {human ? (
            <Composer
              key="send"
              label="Reply to the customer"
              placeholder="Reply to the customer as yourself…"
              button="Send"
              onSubmit={(text) => run({ action: "send", text })}
            />
          ) : business.assistantOn ? (
            <Composer
              key="whisper"
              whisper
              label="Whisper to your AI"
              placeholder="Whisper to your AI. Only it sees this, e.g. “Yes, delivery to Ikeja is ₦3,000”"
              button="Whisper"
              canRemember={can(role, "steer")}
              onSubmit={(text, remember) => run({ action: "whisper", text, remember })}
            />
          ) : (
            <p className="text-sm text-neutral-600">
              Your AI is off. Take over to reply{role === "owner" ? ", or switch it on in Setup" : ""}.
            </p>
          )}
        </div>
      </section>

      <aside className="hidden w-64 shrink-0 overflow-y-auto border-l border-line p-4 lg:block">
        <h2 className="text-xs font-bold uppercase tracking-wider text-brand">Customer</h2>
        <dl className="mt-3 space-y-3 text-sm">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-neutral-500">{label}</dt>
              <dd className={value ? "" : "text-neutral-400"}>{value ?? "Not known yet"}</dd>
            </div>
          ))}
        </dl>
        {conversation.order && (
          <>
            <h2 className="mt-6 text-xs font-bold uppercase tracking-wider text-brand">Order</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {conversation.order.lines.map((line) => (
                <li key={line.productId} className="flex justify-between gap-2">
                  <span>
                    {line.qty} × {line.name}
                  </span>
                  <span className="shrink-0 text-neutral-600">
                    {line.price === null ? "on request" : formatPrice(line.price * line.qty)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between border-t border-line pt-2 text-sm font-bold">
              <span>Total</span>
              <span>
                {formatPrice(conversation.order.total)}
                {conversation.order.unpriced ? " +" : ""}
              </span>
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              From the product list{conversation.order.at ? `, ${timeLabel(conversation.order.at)}` : ""}.
              Delivery not included.
            </p>
          </>
        )}
      </aside>
    </div>
  );
}

/** "Payment proof received: says ₦4,600 from …. Check your bank app…" → ": ₦4,600 from …" */
function receiptSummary(detail: string) {
  const says = detail.match(/: says (.*?)\. Check your bank app/)?.[1];
  return says ? `: ${says}` : "";
}

function ReceiptNote({ receipt }: { receipt: ReceiptReading | null | undefined }) {
  if (!receipt) return <p className="mt-1 text-xs text-neutral-500">We couldn&apos;t read this file.</p>;
  if (!receipt.isReceipt) {
    return <p className="mt-1 text-xs text-neutral-500">This doesn&apos;t look like a payment receipt.</p>;
  }
  const rows: [string, string | null][] = [
    ["Amount", receipt.amount === null ? null : formatPrice(receipt.amount)],
    ["From", receipt.sender],
    ["To", [receipt.recipient, receipt.recipientAccount].filter(Boolean).join(" · ") || null],
    ["Date", receipt.date],
    ["Reference", receipt.reference],
    ["Status", receipt.status],
  ];
  return (
    <div className="mt-2 rounded-lg bg-panel p-2 text-xs">
      <p className="font-semibold">What the receipt says</p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-neutral-500">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
      </dl>
      <p className="mt-1 font-semibold text-brand">Receipts can be faked. Check your bank app before releasing the order.</p>
    </div>
  );
}

function Bubble({
  entry,
  who,
  filesPath,
}: {
  entry: Entry;
  who: (by: Sender | undefined) => string;
  filesPath: string;
}) {
  if (entry.kind === "whisper") {
    const by = who(entry.by);
    return (
      <div className="ml-auto max-w-[80%] rounded-xl border border-dashed border-amber-400 bg-whisper px-3 py-2 text-sm">
        <p className="text-xs font-semibold text-amber-900">
          {by === "You" ? "Your whisper" : `Whisper from ${by}`} ·{" "}
          {entry.used ? "used" : "waiting for AI"} · only your team and the AI see this
        </p>
        <p className="whitespace-pre-wrap break-words">{entry.text}</p>
      </div>
    );
  }
  const customer = entry.author === "customer";
  return (
    <div
      className={`w-fit max-w-[80%] rounded-xl px-3 py-2 text-sm ${
        customer
          ? "bg-white"
          : `ml-auto text-white ${entry.author === "ai" ? "bg-ink" : "bg-brand-dark"}`
      }`}
    >
      {entry.attachment ? (
        <>
          <AttachmentView
            auth={ownerClient().auth}
            url={`${filesPath}/${entry.id}`}
            attachment={entry.attachment}
          />
          <ReceiptNote receipt={entry.receipt} />
        </>
      ) : (
        <p className="whitespace-pre-wrap break-words">{entry.text}</p>
      )}
      {entry.payment?.length ? (
        <div className="mt-2">
          <PaymentCard accounts={entry.payment} />
        </div>
      ) : null}
      {entry.products?.length ? (
        <div className="mt-2">
          <ProductCards products={entry.products} />
        </div>
      ) : null}
      <p className={`mt-1 text-xs ${customer ? "text-neutral-500" : "text-white/70"}`}>
        {customer ? "Customer" : entry.author === "ai" ? "AI" : who(entry.by)}
        {entry.voice && " · voice note"} · {timeLabel(entry.createdAt)}
      </p>
    </div>
  );
}

function Composer({
  label,
  placeholder,
  button,
  whisper = false,
  canRemember = false,
  onSubmit,
}: {
  label: string;
  placeholder: string;
  button: string;
  whisper?: boolean;
  canRemember?: boolean;
  onSubmit: (text: string, remember: boolean) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const [remember, setRemember] = useState(false);
  const [sending, setSending] = useState(false);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    // Clear right away; give the text back only if it failed and nothing new was typed.
    setText("");
    const ok = await onSubmit(value, remember);
    if (ok) setRemember(false);
    else setText((current) => current || value);
    setSending(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex items-end gap-2">
        <textarea
          aria-label={label}
          rows={2}
          maxLength={whisper ? 1000 : 2000}
          placeholder={placeholder}
          className={`${inputClass} resize-none ${whisper ? "border-dashed border-amber-400 bg-whisper" : ""}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <Button type="submit" disabled={sending || !text.trim()}>
          {button}
        </Button>
      </div>
      {whisper && canRemember && (
        <label className="flex items-center gap-2 text-xs text-neutral-600">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          Remember this for every customer
        </label>
      )}
    </form>
  );
}
