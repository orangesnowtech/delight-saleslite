"use client";

import { onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { collection, limitToLast, onSnapshot, orderBy, query } from "firebase/firestore";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { apiFetch, errorText, visitorClient } from "@/lib/client/firebase";
import type { Message, ProductCard, PublicBusiness } from "@/lib/types";
import { AttachmentView } from "@/components/attachment-view";
import { PaymentCard } from "@/components/payment-card";
import { ProductCards } from "@/components/product-cards";
import { useBasket, type BasketLine } from "@/lib/client/basket";
import { shrinkPhoto } from "@/lib/client/image";
import { BasketBar, BasketSheet, MenuSheet, OrderSheet } from "./basket";
import { useRecorder } from "./use-recorder";

type Sent = Pick<
  Message,
  | "author"
  | "text"
  | "voice"
  | "products"
  | "payment"
  | "attachment"
  | "order"
  | "orderChange"
  | "basket"
> & {
  id: string;
};
/** Shown immediately, until the stored message with the same id arrives. */
type Pending = {
  id: string;
  text: string;
  audio: Blob | null;
  file: { blob: Blob; name: string } | null;
  /** A basket being sent as an order. Only ids and quantities go to the server, which prices it. */
  order?: BasketLine[];
  /** Asking to cancel the order already sent. */
  cancel?: boolean;
  error: string;
};

const MAX_FILE_BYTES = 8 * 1024 * 1024;

/**
 * Basket changes the AI made that this browser hasn't applied yet. Only those since the last
 * order the customer sent count, and each AI message is applied once (remembered here).
 */
function unappliedChanges(bid: string, list: Sent[]) {
  const key = `basket-applied:${bid}`;
  let applied: string[] = [];
  try {
    applied = JSON.parse(localStorage.getItem(key) ?? "[]");
  } catch {}
  const lastOrder = list.findLastIndex((m) => m.order);
  const fresh = list.slice(lastOrder + 1).filter((m) => m.author === "ai" && m.basket?.length && !applied.includes(m.id));
  if (fresh.length) {
    try {
      localStorage.setItem(key, JSON.stringify([...applied, ...fresh.map((m) => m.id)].slice(-100)));
    } catch {}
  }
  return fresh.flatMap((m) => m.basket ?? []);
}

export function Chat() {
  const { bid } = useParams<{ bid: string }>();
  const [business, setBusiness] = useState<PublicBusiness | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState("");
  const [messages, setMessages] = useState<Sent[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [inFlight, setInFlight] = useState(0);
  const [text, setText] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const basket = useBasket(bid);
  const applyBasket = basket.apply;
  /** Cards showing "How many?" after the customer tapped Add. */
  const [asking, setAsking] = useState<Set<string>>(new Set());
  const [sheet, setSheet] = useState<"menu" | "basket" | "order" | null>(null);
  const [orderError, setOrderError] = useState("");

  useEffect(() => {
    const { auth, db } = visitorClient();
    let stopMessages = () => {};

    apiFetch<PublicBusiness>(auth, `/api/chat/${encodeURIComponent(bid)}`, { method: "GET" })
      .then(setBusiness)
      .catch((error) => setFailed(errorText(error)));

    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopMessages();
      if (!user) {
        signInAnonymously(auth).catch((error) => {
          console.error(error);
          setFailed("Chat couldn't start. Please refresh the page.");
        });
        return;
      }
      setReady(true);
      stopMessages = onSnapshot(
        query(
          collection(db, `businesses/${bid}/conversations/web_${user.uid}/messages`),
          orderBy("createdAt"),
          limitToLast(200),
        ),
        (snapshot) => {
          const list = snapshot.docs.map((d) => ({ ...(d.data() as Message), id: d.id }));
          setMessages(list);
          // The AI put quantities in the basket from what the customer said.
          const changes = unappliedChanges(bid, list);
          if (changes.length) {
            applyBasket(changes);
            setAsking((current) => {
              const next = new Set(current);
              for (const change of changes) next.delete(change.id);
              return next;
            });
          }
        },
        (error) => {
          console.error(error);
          setFailed("Chat disconnected. Please refresh the page.");
        },
      );
    });
    return () => {
      stopAuth();
      stopMessages();
    };
  }, [bid, applyBasket]);

  // The latest order state is on the newest message that carries one.
  const lastOrder = messages.findLast((m) => m.order);
  const openOrder = lastOrder?.order && lastOrder.orderChange !== "cancelled" ? lastOrder.order : null;

  const unsent = pending.filter((p) => !messages.some((m) => m.id === p.id));
  const lastIsCustomer = unsent.length > 0 || messages.at(-1)?.author === "customer";
  const typing = inFlight > 0 && lastIsCustomer && !unsent.some((p) => p.error);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length, unsent.length, typing]);

  async function deliver(message: Pending) {
    setPending((list) => [...list.filter((p) => p.id !== message.id), { ...message, error: "" }]);
    setInFlight((n) => n + 1);
    try {
      const form = new FormData();
      // Reusing the id on retry means a message can never be stored twice.
      form.set("id", message.id);
      if (message.cancel) form.set("cancelOrder", "1");
      else if (message.order) {
        form.set("order", JSON.stringify(message.order.map((l) => ({ productId: l.id, qty: l.qty }))));
      }
      else if (message.file) form.set("receipt", message.file.blob, message.file.name);
      else if (message.audio) form.set("audio", message.audio, "voice-note");
      else form.set("text", message.text);
      await apiFetch(visitorClient().auth, `/api/chat/${bid}`, { method: "POST", form });
    } catch (error) {
      // A refused cancel goes back to the order sheet.
      if (message.cancel) {
        setPending((list) => list.filter((p) => p.id !== message.id));
        setOrderError(errorText(error));
        setSheet("order");
        return;
      }
      // A refused order (e.g. something sold out) goes back to the basket to fix, not a retry.
      if (message.order) {
        setPending((list) => list.filter((p) => p.id !== message.id));
        basket.restore(message.order);
        setOrderError(errorText(error));
        setSheet("basket");
        return;
      }
      setPending((list) =>
        list.map((p) => (p.id === message.id ? { ...p, error: errorText(error) } : p)),
      );
    } finally {
      setInFlight((n) => n - 1);
    }
  }

  const recorder = useRecorder((audio) =>
    deliver({ id: crypto.randomUUID(), text: "Voice note", audio, file: null, error: "" }),
  );
  const [fileError, setFileError] = useState("");

  async function attach(file: File | undefined) {
    if (!file || !ready) return;
    setFileError("");
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf && !file.type.startsWith("image/")) {
      return setFileError("Send a screenshot, photo or PDF of your receipt.");
    }
    // Photos shrink a lot without losing legibility; PDFs are sent as they are.
    const blob = isPdf ? file : await shrinkPhoto(file);
    if (blob.size > MAX_FILE_BYTES) return setFileError("That file is too big. Send one under 8 MB.");
    deliver({
      id: crypto.randomUUID(),
      text: isPdf ? "📎 Sending PDF…" : "📎 Sending photo…",
      audio: null,
      file: { blob, name: isPdf ? file.name : file.name.replace(/\.\w+$/, "") + ".jpg" },
      error: "",
    });
  }

  const say = (text: string) =>
    deliver({ id: crypto.randomUUID(), text, audio: null, file: null, error: "" });

  /** Add from an AI card: in the basket at once, and the AI asks how many. */
  function addFromCard(product: ProductCard) {
    if (!ready) return;
    basket.add(product);
    setAsking((current) => new Set(current).add(product.id));
    say(`Added ${product.name} to my basket`);
  }

  /** The customer answered "how many?" on the card itself. */
  function chooseQty(product: ProductCard, qty: number) {
    basket.setQty(product.id, qty);
    setAsking((current) => {
      const next = new Set(current);
      next.delete(product.id);
      return next;
    });
    say(`${qty} × ${product.name}, please`);
  }

  function cancelOrder() {
    if (!ready) return;
    setOrderError("");
    setSheet(null);
    deliver({
      id: crypto.randomUUID(),
      text: "❌ Cancelling your order…",
      audio: null,
      file: null,
      cancel: true,
      error: "",
    });
  }

  function sendOrder() {
    if (!ready || basket.lines.length === 0) return;
    setOrderError("");
    setSheet(null);
    const lines = basket.lines;
    // Emptied now (the reply can take a few seconds); put back if the order is refused.
    basket.clear();
    deliver({
      id: crypto.randomUUID(),
      text: openOrder ? "🛒 Adding to your order…" : "🛒 Sending your order…",
      audio: null,
      file: null,
      order: lines,
      error: "",
    });
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const value = text.trim();
    if (!value || !ready) return;
    setText("");
    deliver({ id: crypto.randomUUID(), text: value, audio: null, file: null, error: "" });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  if (failed) return <p className="p-8 text-center text-sm text-neutral-600">{failed}</p>;
  if (!business) return <p className="p-8 text-center text-sm text-neutral-500">Loading…</p>;

  return (
    <main className="mx-auto flex h-dvh max-w-2xl flex-col bg-white">
      <header className="bg-ink px-4 py-3 text-white">
        <h1 className="font-bold">{business.name}</h1>
        <p className="text-xs text-neutral-300">
          {business.assistantName ? `${business.assistantName}, AI assistant` : "AI assistant"}
        </p>
      </header>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-panel p-4" aria-live="polite">
        {business.greeting && <Bubble mine={false} text={business.greeting} />}
        {messages.map((m) => (
          <div key={m.id} className="space-y-2">
            {m.attachment ? (
              <div className="ml-auto w-fit max-w-[85%] rounded-2xl bg-brand p-2 text-white">
                <AttachmentView
                  auth={visitorClient().auth}
                  url={`/api/chat/${encodeURIComponent(bid)}/files/${m.id}`}
                  attachment={m.attachment}
                  light
                />
              </div>
            ) : (
              <Bubble mine={m.author === "customer"} text={m.text} voice={m.voice} />
            )}
            {m.products?.length ? (
              <ProductCards
                products={m.products}
                basket={basket}
                onAdd={addFromCard}
                asking={asking}
                onQty={chooseQty}
              />
            ) : null}
            {m.payment?.length ? <PaymentCard accounts={m.payment} /> : null}
          </div>
        ))}
        {unsent.map((p) => (
          <div key={p.id}>
            <Bubble mine text={p.text} voice={p.audio !== null} faded />
            {p.error && (
              <p role="alert" className="mt-1 text-right text-xs text-red-700">
                {p.error}{" "}
                <button type="button" className="font-semibold underline" onClick={() => deliver(p)}>
                  Try again
                </button>
              </p>
            )}
          </div>
        ))}
        {typing && <p className="text-xs text-neutral-500">typing…</p>}
        <div ref={bottom} />
      </div>

      <form onSubmit={submit} className="space-y-2 border-t border-line p-3">
        {!recorder.recording && (
          <BasketBar
            basket={basket}
            order={openOrder}
            onMenu={() => setSheet("menu")}
            onBasket={() => setSheet("basket")}
            onOrder={() => {
              setOrderError("");
              setSheet("order");
            }}
          />
        )}
        {(recorder.error || fileError) && (
          <p role="alert" className="text-xs text-red-700">
            {recorder.error || fileError}
          </p>
        )}
        {recorder.recording ? (
          <div className="flex items-center gap-2">
            <p className="flex-1 text-sm font-semibold text-brand">
              ● Recording {recorder.seconds}s
            </p>
            <ChatButton label="Cancel" onClick={recorder.cancel} light />
            <ChatButton label="Send" onClick={recorder.finish} />
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <textarea
              aria-label="Message"
              rows={1}
              maxLength={2000}
              placeholder="Type a message"
              className="w-full resize-none rounded-2xl border border-neutral-300 px-4 py-2 text-base"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
            />
            {text.trim() ? (
              <button
                type="submit"
                disabled={!ready}
                className="shrink-0 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Send
              </button>
            ) : (
              <>
                <label
                  className={`shrink-0 cursor-pointer rounded-full border border-line px-4 py-2 text-sm font-semibold ${ready ? "" : "pointer-events-none opacity-50"}`}
                >
                  Attach
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="sr-only"
                    onChange={(e) => {
                      void attach(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <ChatButton label="Voice" onClick={recorder.start} light />
              </>
            )}
          </div>
        )}
      </form>
      {sheet === "menu" && (
        <MenuSheet
          bid={bid}
          basket={basket}
          onClose={() => setSheet(null)}
          onBasket={() => setSheet("basket")}
        />
      )}
      {sheet === "order" && openOrder && (
        <OrderSheet
          order={openOrder}
          error={orderError}
          onClose={() => setSheet(null)}
          onAdd={() => setSheet("menu")}
          onCancel={cancelOrder}
        />
      )}
      {sheet === "basket" && (
        <BasketSheet
          basket={basket}
          adding={openOrder !== null}
          error={orderError}
          onClose={() => setSheet(null)}
          onMenu={() => setSheet("menu")}
          onSend={sendOrder}
        />
      )}
    </main>
  );
}

function ChatButton(props: { label: string; onClick: () => void; light?: boolean }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${
        props.light ? "border border-line" : "bg-brand text-white"
      }`}
    >
      {props.label}
    </button>
  );
}

function Bubble(props: { mine: boolean; text: string; voice?: boolean; faded?: boolean }) {
  return (
    <div
      className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm ${
        props.mine ? "ml-auto bg-brand text-white" : "bg-white"
      } ${props.faded ? "opacity-70" : ""}`}
    >
      {props.voice && <span className="block text-xs opacity-80">Voice note</span>}
      {props.voice && props.faded ? "Sending…" : props.text}
    </div>
  );
}
