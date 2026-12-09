"use client";

import type { Timestamp } from "firebase/firestore";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, inputClass, PageHeader } from "@/components/ui";
import { apiFetch, errorText, ownerClient } from "@/lib/client/firebase";
import { useLiveList } from "@/lib/client/live";
import { ownerApi, useOwner } from "@/lib/client/owner";
import {
  MAX_PRODUCTS,
  defaultGreeting,
  settingsSchema,
  type ExtractedProduct,
  type Faq,
  type Product,
  type Questionnaire,
  type Settings,
} from "@/lib/types";
import { ProductReview } from "../products/review";
import { BankAccounts, Locations, mergeLocations } from "./sections";

const DETAILS = [
  ["about", "What do you sell, and to whom?", "Phones and accessories, UK-used and brand new…", 1500],
  ["location", "Where are you?", "Shop 14, Computer Village, Ikeja", 400],
  ["hours", "When are you open?", "Mon–Sat, 9am–6pm", 300],
  ["delivery", "How does delivery work?", "Lagos ₦3,000 same day. Outside Lagos ₦5,000, 2–3 days", 600],
  ["payment", "How do customers pay?", "Transfer before delivery, or POS in the shop", 600],
] as const;

const TEXT_FIELDS = [
  ["name", "business name"],
  ["about", "what you sell"],
  ["location", "location"],
  ["hours", "opening hours"],
  ["delivery", "delivery"],
  ["payment", "payment"],
  ["assistantName", "assistant's name"],
  ["greeting", "greeting"],
] as const;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Fills the form from a questionnaire without losing anything: answered fields replace
 * what's there, questions are matched by wording and updated or added.
 * Products and instructions are reviewed separately, since they save elsewhere.
 */
function applyQuestionnaire(form: Settings, q: Questionnaire) {
  const next: Settings = { ...form };
  const filled: string[] = [];
  for (const [key, label] of TEXT_FIELDS) {
    if (q[key]) {
      next[key] = q[key];
      filled.push(label);
    }
  }
  if (q.tone) {
    next.tone = q.tone;
    filled.push("tone");
  }
  // The greeting made at sign-up names the business; follow a rename unless it was customised.
  if (!q.greeting && q.name && form.greeting === defaultGreeting(form.name)) {
    next.greeting = defaultGreeting(q.name);
  }

  const faqs = [...form.faqs];
  for (const item of q.faqs) {
    const index = faqs.findIndex((f) => sameName(f.question, item.question));
    if (index >= 0) faqs[index] = { ...faqs[index], ...item };
    else faqs.push({ id: crypto.randomUUID(), ...item });
  }
  next.faqs = faqs.slice(0, 60);

  const { locations, added: newLocations } = mergeLocations(form.locations, q.locations);
  next.locations = locations;

  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const parts = [
    ...(filled.length ? [filled.join(", ")] : []),
    ...(q.faqs.length ? [count(q.faqs.length, "question")] : []),
    ...(newLocations ? [count(newLocations, "store location")] : []),
  ];
  return { next, summary: parts.join("; ") };
}

/** Rules from the questionnaire, ticked by the owner and added to Steer. */
function InstructionReview({
  bid,
  items,
  onDone,
}: {
  bid: string;
  items: string[];
  onDone: (message: string) => void;
}) {
  const [picked, setPicked] = useState(() => new Set(items.map((_, i) => i)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add() {
    setBusy(true);
    setError("");
    let added = 0;
    try {
      // One at a time keeps them in the questionnaire's order.
      for (const i of [...picked].sort((a, b) => a - b)) {
        await ownerApi("POST", `/api/businesses/${bid}/directives`, { text: items[i] });
        added++;
      }
      onDone(`Added ${added} instruction${added === 1 ? "" : "s"}. See them on the Steer page.`);
    } catch (cause) {
      setError(`Added ${added}, then: ${errorText(cause)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line bg-white p-4">
      <div>
        <h2 className="font-bold">Instructions for your AI</h2>
        <p className="text-sm text-neutral-600">
          The questionnaire also says how the AI should behave. Tick the ones to keep; they go on
          the Steer page, where you can change or remove them any time.
        </p>
      </div>
      <ul className="space-y-1">
        {items.map((text, i) => (
          <li key={i}>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-panel">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-brand"
                checked={picked.has(i)}
                onChange={() =>
                  setPicked((current) => {
                    const next = new Set(current);
                    if (next.has(i)) next.delete(i);
                    else next.add(i);
                    return next;
                  })
                }
              />
              <span className="text-sm">{text}</span>
            </label>
          </li>
        ))}
      </ul>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <Button onClick={add} disabled={busy || picked.size === 0}>
          {busy ? "Adding…" : `Add ${picked.size} instruction${picked.size === 1 ? "" : "s"}`}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => onDone("")}>
          Skip
        </Button>
      </div>
    </section>
  );
}

function QuestionnaireUpload({ bid, onRead }: { bid: string; onRead: (q: Questionnaire, file: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    if (file.size > 10 * 1024 * 1024) return setError("That file is too big. Upload one under 10 MB.");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const answers = await apiFetch<Questionnaire>(ownerClient().auth, `/api/businesses/${bid}/questionnaire`, {
        method: "POST",
        form,
      });
      onRead(answers, file.name);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-dashed border-neutral-400 bg-panel p-4">
      <div>
        <h2 className="font-bold">Have a filled questionnaire?</h2>
        <p className="text-sm text-neutral-600">
          Upload it and we&apos;ll fill in this page for you. PDF, Word, Excel, or a photo of a paper
          form. You can check everything before saving.
        </p>
      </div>
      <label
        className={`inline-block cursor-pointer rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 ${busy ? "pointer-events-none opacity-50" : ""}`}
      >
        {busy ? "Reading your questionnaire…" : "Upload questionnaire"}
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
    </section>
  );
}

export function Setup() {
  const { bid, business } = useOwner();
  // Edits live here until saved; the form starts from what's stored.
  const [form, setForm] = useState<Settings>(business);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const [imported, setImported] = useState("");
  const [extras, setExtras] = useState<{
    file: string;
    instructions: string[];
    products: ExtractedProduct[];
  } | null>(null);
  const [extrasDone, setExtrasDone] = useState<string[]>([]);
  const stored = useLiveList<Product<Timestamp>>(`businesses/${bid}/products`, "name", MAX_PRODUCTS);

  function importAnswers(answers: Questionnaire, file: string) {
    const { next, summary } = applyQuestionnaire(form, answers);
    setForm(next);
    setStatus("idle");
    setExtrasDone([]);
    setExtras(
      answers.instructions.length || answers.products.length
        ? { file, instructions: answers.instructions, products: answers.products }
        : null,
    );
    setImported(
      summary
        ? `Filled in from ${file}: ${summary}. Check the details below, then press Save.`
        : answers.instructions.length || answers.products.length
          ? `Read ${file}. Review what we found below.`
          : `We couldn't find any business details in ${file}. Try another file or fill this page in yourself.`,
    );
  }

  const finishExtra = (kind: "instructions" | "products") => (message: string) => {
    setExtras((current) => (current ? { ...current, [kind]: [] } : current));
    if (message) setExtrasDone((done) => [...done, message]);
  };

  function update(change: Partial<Settings>) {
    setForm((current) => ({ ...current, ...change }));
    setStatus("idle");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    const parsed = settingsSchema.safeParse(form);
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      const [list, index] = issue.path;
      const where =
        list === "locations" ? `Store location ${Number(index) + 1}: `
        : list === "bankAccounts" ? `Bank account ${Number(index) + 1}: `
        : list === "faqs" ? `Question ${Number(index) + 1}: `
        : "";
      return setError(where + issue.message);
    }
    setStatus("saving");
    try {
      await ownerApi("PUT", `/api/businesses/${bid}`, parsed.data);
      setStatus("saved");
      setImported("");
    } catch (cause) {
      setError(errorText(cause));
      setStatus("idle");
    }
  }

  const setFaq = (id: string, change: Partial<Faq>) =>
    update({ faqs: form.faqs.map((f) => (f.id === id ? { ...f, ...change } : f)) });

  return (
    <form onSubmit={save} className="mx-auto max-w-3xl space-y-10 p-6">
      <PageHeader title="Tell your AI about your business">
        It only tells customers what you write here, so the more you fill in, the better it sells.
      </PageHeader>

      <QuestionnaireUpload bid={bid} onRead={importAnswers} />
      {imported && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {imported}
        </p>
      )}
      {extras && extras.instructions.length > 0 && (
        <InstructionReview
          key={`i-${extras.file}`}
          bid={bid}
          items={extras.instructions}
          onDone={finishExtra("instructions")}
        />
      )}
      {extras && extras.products.length > 0 && stored.data && (
        <ProductReview
          key={`p-${extras.file}`}
          bid={bid}
          found={extras.products}
          existing={stored.data}
          source={extras.file}
          onDone={finishExtra("products")}
        />
      )}
      {extrasDone.map((message) => (
        <p key={message} role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
          {message}
        </p>
      ))}

      <label className="flex items-center gap-4 rounded-xl border border-line p-4">
        <input
          type="checkbox"
          className="size-5 accent-brand"
          checked={form.assistantOn}
          onChange={(e) => update({ assistantOn: e.target.checked })}
        />
        <span>
          <span className="block font-semibold">Assistant on</span>
          <span className="text-sm text-neutral-600">When on, it answers every customer.</span>
        </span>
      </label>

      <section className="space-y-4">
        <h2 className="text-lg font-bold">Business</h2>
        <Field label="Business name">
          <input
            required
            maxLength={120}
            className={inputClass}
            value={form.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </Field>
        {DETAILS.map(([key, label, placeholder, max]) => (
          <Field key={key} label={label}>
            <textarea
              rows={2}
              maxLength={max}
              placeholder={placeholder}
              className={inputClass}
              value={form[key]}
              onChange={(e) => update({ [key]: e.target.value })}
            />
          </Field>
        ))}
      </section>

      <p className="rounded-xl border border-line p-4 text-sm">
        <span className="font-semibold">Products and prices</span> now have their own page, with
        photos and menu uploads.{" "}
        <Link href="/products" className="font-semibold text-brand hover:underline">
          Go to Products
        </Link>
      </p>

      <section className="space-y-4">
        <h2 className="text-lg font-bold">Questions customers always ask</h2>
        {form.faqs.map((faq) => (
          <fieldset key={faq.id} className="space-y-2 rounded-xl border border-line p-4">
            <legend className="sr-only">{faq.question || "New question"}</legend>
            <input
              aria-label="Question"
              placeholder="Do you accept swaps?"
              maxLength={300}
              className={inputClass}
              value={faq.question}
              onChange={(e) => setFaq(faq.id, { question: e.target.value })}
            />
            <textarea
              aria-label="Answer"
              placeholder="Yes, bring your phone to the shop and we'll value it."
              rows={2}
              maxLength={1000}
              className={inputClass}
              value={faq.answer}
              onChange={(e) => setFaq(faq.id, { answer: e.target.value })}
            />
            <div className="text-right">
              <Button
                variant="ghost"
                onClick={() => update({ faqs: form.faqs.filter((f) => f.id !== faq.id) })}
              >
                Remove
              </Button>
            </div>
          </fieldset>
        ))}
        <Button
          variant="outline"
          disabled={form.faqs.length >= 60}
          onClick={() =>
            update({ faqs: [...form.faqs, { id: crypto.randomUUID(), question: "", answer: "" }] })
          }
        >
          Add question
        </Button>
      </section>

      <Locations bid={bid} locations={form.locations} onChange={(locations) => update({ locations })} />

      <BankAccounts
        accounts={form.bankAccounts}
        onChange={(bankAccounts) => update({ bankAccounts })}
      />

      <section className="space-y-4">
        <h2 className="text-lg font-bold">Personality</h2>
        <Field label="Assistant's name" hint="Optional. Shown to customers.">
          <input
            maxLength={60}
            placeholder="Ada"
            className={inputClass}
            value={form.assistantName}
            onChange={(e) => update({ assistantName: e.target.value })}
          />
        </Field>
        <Field label="Tone">
          <select
            className={inputClass}
            value={form.tone}
            onChange={(e) => update({ tone: e.target.value as Settings["tone"] })}
          >
            <option value="friendly">Friendly</option>
            <option value="professional">Professional</option>
            <option value="playful">Playful</option>
          </select>
        </Field>
        <Field label="Greeting" hint="The first thing a customer sees.">
          <input
            maxLength={300}
            className={inputClass}
            value={form.greeting}
            onChange={(e) => update({ greeting: e.target.value })}
          />
        </Field>
      </section>

      <div className="sticky bottom-0 space-y-2 border-t border-line bg-white py-4">
        <ErrorNote>{error}</ErrorNote>
        <div className="flex items-center gap-4">
          <Button type="submit" disabled={status === "saving"}>
            {status === "saving" ? "Saving…" : "Save"}
          </Button>
          {status === "saved" && (
            <span role="status" className="text-sm text-green-800">
              Saved. Your AI is using this now.
            </span>
          )}
        </div>
      </div>
    </form>
  );
}
