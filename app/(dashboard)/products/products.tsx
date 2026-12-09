"use client";

import type { Timestamp } from "firebase/firestore";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, inputClass, Notice, PageHeader } from "@/components/ui";
import { apiFetch, errorText, ownerClient } from "@/lib/client/firebase";
import { shrinkPhoto } from "@/lib/client/image";
import { useLiveList, type WithId } from "@/lib/client/live";
import { ownerApi, useOwner } from "@/lib/client/owner";
import { formatPrice } from "@/lib/money";
import {
  can,
  MAX_PRODUCTS,
  productSchema,
  type ExtractedProduct,
  type Product,
  type ProductInput,
} from "@/lib/types";
import { ProductReview } from "./review";

type Stored = WithId<Product<Timestamp>>;
const OTHER = "Other";

async function uploadPhoto(bid: string, pid: string, file: File) {
  const form = new FormData();
  form.set("file", await shrinkPhoto(file), "photo.jpg");
  await apiFetch(ownerClient().auth, `/api/businesses/${bid}/products/${pid}/photo`, {
    method: "POST",
    form,
  });
}

export function Products() {
  const { bid, role } = useOwner();
  // Staff only mark things in or out of stock.
  const canEdit = can(role, "editProducts");
  const products = useLiveList<Product<Timestamp>>(`businesses/${bid}/products`, "name", MAX_PRODUCTS);
  const [editing, setEditing] = useState<Stored | "new" | null>(null);
  const [imported, setImported] = useState<{ found: ExtractedProduct[]; source: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");

  const all = useMemo(() => products.data ?? [], [products.data]);
  // One spelling per category, whatever the capitals ("Pastries" and "PASTRIES" are one group).
  const categories = useMemo(() => {
    const names = new Map<string, string>();
    for (const p of all) if (p.category) names.set(p.category.toLowerCase(), names.get(p.category.toLowerCase()) ?? p.category);
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }, [all]);
  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const shown = term
      ? all.filter((p) => `${p.name} ${p.category} ${p.details}`.toLowerCase().includes(term))
      : all;
    const label = (category: string) =>
      categories.find((c) => c.toLowerCase() === category.toLowerCase()) ?? OTHER;
    const byCategory = new Map<string, Stored[]>();
    for (const product of shown) {
      const group = product.category ? label(product.category) : OTHER;
      byCategory.set(group, [...(byCategory.get(group) ?? []), product]);
    }
    return [...byCategory.entries()].sort(([a], [b]) =>
      a === OTHER ? 1 : b === OTHER ? -1 : a.localeCompare(b),
    );
  }, [all, search, categories]);

  if (products.error) return <Notice>{products.error}</Notice>;
  if (!products.data) return <Notice>Loading…</Notice>;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <PageHeader title="Products">
        Everything your AI can sell. It only quotes the prices here, and shows photos to customers
        who want to see something.
      </PageHeader>

      {!canEdit ? (
        <p className="rounded-lg bg-panel px-3 py-2 text-sm text-neutral-600">
          You can mark products in or out of stock. Ask a supervisor or the owner to change prices
          or add products.
        </p>
      ) : imported ? (
        <ProductReview
          bid={bid}
          found={imported.found}
          existing={all}
          source={imported.source}
          onDone={(message) => {
            setImported(null);
            setNotice(message);
          }}
        />
      ) : (
        <CatalogueUpload
          bid={bid}
          onRead={(found, source) => {
            setNotice("");
            if (found.length) setImported({ found, source });
            else setNotice(`We couldn't find any products in ${source}.`);
          }}
        />
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {canEdit && (
          <Button onClick={() => setEditing("new")} disabled={all.length >= MAX_PRODUCTS}>
            Add a product
          </Button>
        )}
        {all.length > 0 && (
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search products"
            className={`${inputClass} max-w-xs`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        <span className="text-sm text-neutral-500">
          {all.length} product{all.length === 1 ? "" : "s"}
        </span>
      </div>

      {all.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-neutral-500">
          No products yet. Upload a menu or price list above, or add them one at a time.
        </p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-neutral-500">Nothing matches “{search}”.</p>
      ) : (
        groups.map(([category, items]) => (
          <section key={category} className="space-y-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-neutral-500">
              {category} <span className="font-normal">({items.length})</span>
            </h2>
            <ul className="divide-y divide-line rounded-xl border border-line bg-white">
              {items.map((product) => (
                <ProductRow
                  key={product.id}
                  bid={bid}
                  product={product}
                  onEdit={canEdit ? () => setEditing(product) : null}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {editing && (
        <ProductEditor
          bid={bid}
          product={editing === "new" ? null : (all.find((p) => p.id === editing.id) ?? editing)}
          categories={categories}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function Thumbnail({ url, name, size }: { url: string | null; name: string; size: number }) {
  return (
    <span
      className="relative block shrink-0 overflow-hidden rounded-lg bg-panel"
      style={{ width: size, height: size }}
    >
      {url ? (
        <Image src={url} alt={name} fill sizes={`${size}px`} className="object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-[10px] text-neutral-400">
          No photo
        </span>
      )}
    </span>
  );
}

function ProductRow({
  bid,
  product,
  onEdit,
}: {
  bid: string;
  product: Stored;
  onEdit: (() => void) | null;
}) {
  const [busy, setBusy] = useState(false);

  async function toggleStock() {
    setBusy(true);
    const { name, category, price, details, available } = product;
    try {
      await ownerApi("PUT", `/api/businesses/${bid}/products/${product.id}`, {
        name,
        category,
        price,
        details,
        available: !available,
      });
    } catch (cause) {
      alert(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex items-center gap-3 p-3">
      <Thumbnail url={product.imageUrl} name={product.name} size={56} />
      <button
        type="button"
        onClick={onEdit ?? undefined}
        disabled={!onEdit}
        className="min-w-0 flex-1 text-left"
      >
        <span className={`block font-semibold ${onEdit ? "hover:text-brand" : ""}`}>{product.name}</span>
        <span className="block text-sm">{formatPrice(product.price)}</span>
        {product.details && (
          <span className="line-clamp-1 block text-xs text-neutral-500">{product.details}</span>
        )}
      </button>
      <label className="flex shrink-0 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-brand"
          checked={product.available}
          disabled={busy}
          onChange={toggleStock}
        />
        <span className={product.available ? "" : "font-semibold text-brand"}>
          {product.available ? "In stock" : "Out of stock"}
        </span>
      </label>
      {onEdit && (
        <Button variant="outline" onClick={onEdit} className="shrink-0">
          Edit
        </Button>
      )}
    </li>
  );
}

function CatalogueUpload({
  bid,
  onRead,
}: {
  bid: string;
  onRead: (found: ExtractedProduct[], source: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    if (file.size > 15 * 1024 * 1024) return setError("That file is too big. Upload one under 15 MB.");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const { products } = await apiFetch<{ products: ExtractedProduct[] }>(
        ownerClient().auth,
        `/api/businesses/${bid}/products/import`,
        { method: "POST", form },
      );
      onRead(products, file.name);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-dashed border-neutral-400 bg-panel p-4">
      <div>
        <h2 className="font-bold">Upload a menu, price list or catalogue</h2>
        <p className="text-sm text-neutral-600">
          PDF, Word, Excel, or a photo of a printed menu. We&apos;ll list every item and price for you
          to check before anything is saved. Items you already have are updated, not duplicated.
        </p>
      </div>
      <label
        className={`inline-block cursor-pointer rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 ${busy ? "pointer-events-none opacity-50" : ""}`}
      >
        {busy ? "Reading your file… this can take a minute" : "Upload file"}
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

const BLANK: ProductInput = { name: "", category: "", price: null, details: "", available: true };

function ProductEditor({
  bid,
  product,
  categories,
  onClose,
}: {
  bid: string;
  product: Stored | null;
  categories: string[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<ProductInput>(() =>
    product
      ? {
          name: product.name,
          category: product.category,
          price: product.price,
          details: product.details,
          available: product.available,
        }
      : BLANK,
  );
  // A new product's photo waits until the product exists; url is its local preview.
  const [photo, setPhotoState] = useState<{ file: File; url: string } | null>(null);
  const latestPhoto = useRef(photo);
  const [busy, setBusy] = useState<"" | "saving" | "photo" | "deleting">("");
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function setPhoto(file: File | null) {
    if (latestPhoto.current) URL.revokeObjectURL(latestPhoto.current.url);
    const next = file ? { file, url: URL.createObjectURL(file) } : null;
    latestPhoto.current = next;
    setPhotoState(next);
  }
  useEffect(
    () => () => {
      if (latestPhoto.current) URL.revokeObjectURL(latestPhoto.current.url);
    },
    [],
  );
  const preview = photo?.url ?? null;

  const update = (change: Partial<ProductInput>) => setForm((current) => ({ ...current, ...change }));

  async function run(kind: typeof busy, work: () => Promise<void>) {
    setBusy(kind);
    setError("");
    try {
      await work();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy("");
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const parsed = productSchema.safeParse(form);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    void run("saving", async () => {
      if (product) {
        await ownerApi("PUT", `/api/businesses/${bid}/products/${product.id}`, parsed.data);
      } else {
        const { id } = await ownerApi<{ id: string }>("POST", `/api/businesses/${bid}/products`, parsed.data);
        if (photo) {
          try {
            await uploadPhoto(bid, id, photo.file);
          } catch (cause) {
            // The product is saved; only the photo failed.
            setError(`Saved, but the photo didn't upload: ${errorText(cause)} Edit the product to try again.`);
            return;
          }
        }
      }
      onClose();
    });
  }

  function choosePhoto(file: File | undefined) {
    if (!file) return;
    if (!product) return setPhoto(file);
    void run("photo", () => uploadPhoto(bid, product.id, file));
  }

  function remove() {
    if (!product || !confirm(`Delete ${product.name}? Your AI will stop offering it.`)) return;
    void run("deleting", async () => {
      await ownerApi("DELETE", `/api/businesses/${bid}/products/${product.id}`);
      onClose();
    });
  }

  const shownPhoto = preview ?? product?.imageUrl ?? null;

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl p-0 backdrop:bg-black/40"
    >
      <form onSubmit={save} className="space-y-4 p-6">
        <h2 className="text-lg font-bold">{product ? "Edit product" : "Add a product"}</h2>

        <div className="flex items-center gap-4">
          <span className="relative block size-24 shrink-0 overflow-hidden rounded-xl bg-panel">
            {shownPhoto ? (
              // Local previews are blob: URLs, which the image optimiser can't fetch.
              preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" className="size-full object-cover" />
              ) : (
                <Image src={shownPhoto} alt={form.name} fill sizes="96px" className="object-cover" />
              )
            ) : (
              <span className="absolute inset-0 grid place-items-center text-xs text-neutral-400">
                No photo
              </span>
            )}
          </span>
          <div className="space-y-2">
            <label
              className={`inline-block cursor-pointer rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold hover:bg-panel ${busy ? "pointer-events-none opacity-50" : ""}`}
            >
              {busy === "photo" ? "Uploading…" : shownPhoto ? "Change photo" : "Add photo"}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={!!busy}
                onChange={(e) => {
                  choosePhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {shownPhoto && (
              <Button
                variant="ghost"
                disabled={!!busy}
                onClick={() =>
                  product && !preview
                    ? void run("photo", () =>
                        ownerApi("DELETE", `/api/businesses/${bid}/products/${product.id}/photo`).then(
                          () => undefined,
                        ),
                      )
                    : setPhoto(null)
                }
              >
                Remove photo
              </Button>
            )}
          </div>
        </div>

        <Field label="Name">
          <input
            required
            maxLength={120}
            placeholder="Smokey jollof rice and chicken"
            className={inputClass}
            value={form.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Price (₦)" hint="Leave blank for “price on request”.">
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder="3500"
              className={inputClass}
              value={form.price ?? ""}
              onChange={(e) =>
                update({ price: e.target.value === "" ? null : Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Category" hint="Optional, e.g. Pastries.">
            <input
              maxLength={60}
              list="product-categories"
              className={inputClass}
              value={form.category}
              onChange={(e) => update({ category: e.target.value })}
            />
            <datalist id="product-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        </div>
        <Field label="Details" hint="Sizes, portions, flavours, what's included.">
          <textarea
            rows={3}
            maxLength={500}
            className={inputClass}
            value={form.details}
            onChange={(e) => update({ details: e.target.value })}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={form.available}
            onChange={(e) => update({ available: e.target.checked })}
          />
          In stock
        </label>

        <ErrorNote>{error}</ErrorNote>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!!busy}>
            {busy === "saving" ? "Saving…" : product ? "Save changes" : "Add product"}
          </Button>
          <Button variant="ghost" disabled={busy === "saving"} onClick={() => dialog.current?.close()}>
            Cancel
          </Button>
          {product && (
            <Button variant="ghost" disabled={!!busy} onClick={remove} className="ml-auto text-brand">
              {busy === "deleting" ? "Deleting…" : "Delete"}
            </Button>
          )}
        </div>
      </form>
    </dialog>
  );
}
