"use client";

import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, inputClass, PageHeader } from "@/components/ui";
import { apiFetch, errorText, ownerClient } from "@/lib/client/firebase";
import { ownerApi, useOwner } from "@/lib/client/owner";
import {
  settingsSchema,
  type Faq,
  type Product,
  type Questionnaire,
  type Settings,
} from "@/lib/types";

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
 * what's there, products and questions are matched by name and updated or added.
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

  const products = [...form.products];
  for (const item of q.products) {
    const index = products.findIndex((p) => sameName(p.name, item.name));
    if (index >= 0) products[index] = { ...products[index], ...item };
    else products.push({ id: crypto.randomUUID(), ...item });
  }
  next.products = products.slice(0, 200);

  const faqs = [...form.faqs];
  for (const item of q.faqs) {
    const index = faqs.findIndex((f) => sameName(f.question, item.question));
    if (index >= 0) faqs[index] = { ...faqs[index], ...item };
    else faqs.push({ id: crypto.randomUUID(), ...item });
  }
  next.faqs = faqs.slice(0, 60);

  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const parts = [
    ...(filled.length ? [filled.join(", ")] : []),
    ...(q.products.length ? [count(q.products.length, "product")] : []),
    ...(q.faqs.length ? [count(q.faqs.length, "question")] : []),
  ];
  return { next, summary: parts.join("; ") };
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

  function importAnswers(answers: Questionnaire, file: string) {
    const { next, summary } = applyQuestionnaire(form, answers);
    setForm(next);
    setStatus("idle");
    setImported(
      summary
        ? `Filled in from ${file}: ${summary}. Check the details below, then press Save.`
        : `We couldn't find any business details in ${file}. Try another file or fill this page in yourself.`,
    );
  }

  function update(change: Partial<Settings>) {
    setForm((current) => ({ ...current, ...change }));
    setStatus("idle");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    const parsed = settingsSchema.safeParse(form);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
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

  const setProduct = (id: string, change: Partial<Product>) =>
    update({ products: form.products.map((p) => (p.id === id ? { ...p, ...change } : p)) });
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

      <section className="space-y-4">
        <h2 className="text-lg font-bold">Products and prices</h2>
        {form.products.map((product) => (
          <fieldset key={product.id} className="space-y-2 rounded-xl border border-line p-4">
            <legend className="sr-only">{product.name || "New product"}</legend>
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Product name"
                placeholder="iPhone 13, 128GB"
                maxLength={120}
                className={`${inputClass} min-w-48 flex-1`}
                value={product.name}
                onChange={(e) => setProduct(product.id, { name: e.target.value })}
              />
              <input
                aria-label="Price in naira"
                type="number"
                min={0}
                step="any"
                placeholder="₦ price, blank if on request"
                className={`${inputClass} sm:w-56`}
                value={product.price ?? ""}
                onChange={(e) =>
                  setProduct(product.id, {
                    price: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              />
            </div>
            <input
              aria-label="Product details"
              placeholder="Colours, condition, warranty…"
              maxLength={500}
              className={inputClass}
              value={product.details}
              onChange={(e) => setProduct(product.id, { details: e.target.value })}
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-brand"
                  checked={product.available}
                  onChange={(e) => setProduct(product.id, { available: e.target.checked })}
                />
                In stock
              </label>
              <Button
                variant="ghost"
                onClick={() => update({ products: form.products.filter((p) => p.id !== product.id) })}
              >
                Remove
              </Button>
            </div>
          </fieldset>
        ))}
        <Button
          variant="outline"
          disabled={form.products.length >= 200}
          onClick={() =>
            update({
              products: [
                ...form.products,
                { id: crypto.randomUUID(), name: "", price: null, details: "", available: true },
              ],
            })
          }
        >
          Add product
        </Button>
      </section>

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
