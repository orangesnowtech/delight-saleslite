"use client";

import { onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { collection, limitToLast, onSnapshot, orderBy, query } from "firebase/firestore";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { apiFetch, errorText, visitorClient } from "@/lib/client/firebase";
import type { Message, PublicBusiness } from "@/lib/types";
import { ProductCards } from "@/components/product-cards";
import { useRecorder } from "./use-recorder";

type Sent = Pick<Message, "author" | "text" | "voice" | "products"> & { id: string };
/** Shown immediately, until the stored message with the same id arrives. */
type Pending = { id: string; text: string; audio: Blob | null; error: string };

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
        (snapshot) =>
          setMessages(snapshot.docs.map((d) => ({ ...(d.data() as Message), id: d.id }))),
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
  }, [bid]);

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
      if (message.audio) form.set("audio", message.audio, "voice-note");
      else form.set("text", message.text);
      await apiFetch(visitorClient().auth, `/api/chat/${bid}`, { method: "POST", form });
    } catch (error) {
      setPending((list) =>
        list.map((p) => (p.id === message.id ? { ...p, error: errorText(error) } : p)),
      );
    } finally {
      setInFlight((n) => n - 1);
    }
  }

  const recorder = useRecorder((audio) =>
    deliver({ id: crypto.randomUUID(), text: "Voice note", audio, error: "" }),
  );

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const value = text.trim();
    if (!value || !ready) return;
    setText("");
    deliver({ id: crypto.randomUUID(), text: value, audio: null, error: "" });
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
            <Bubble mine={m.author === "customer"} text={m.text} voice={m.voice} />
            {m.products?.length ? <ProductCards products={m.products} /> : null}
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

      <form onSubmit={submit} className="space-y-1 border-t border-line p-3">
        {recorder.error && (
          <p role="alert" className="text-xs text-red-700">
            {recorder.error}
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
              <ChatButton label="Voice" onClick={recorder.start} light />
            )}
          </div>
        )}
      </form>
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
