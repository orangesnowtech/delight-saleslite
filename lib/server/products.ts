import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import sharp from "sharp";
import { MAX_PRODUCTS, type Product, type ProductInput } from "@/lib/types";
import { bucket, db, refs } from "./firebase";
import { HttpError } from "./http";

export type StoredProduct = Product & { id: string };

export async function listProducts(bid: string): Promise<StoredProduct[]> {
  const snapshot = await refs.products(bid).orderBy("name").limit(MAX_PRODUCTS).get();
  return snapshot.docs.map((d) => ({ ...(d.data() as Product), id: d.id }));
}

async function roomFor(bid: string, adding: number) {
  const count = (await refs.products(bid).count().get()).data().count;
  if (count + adding > MAX_PRODUCTS) {
    throw new HttpError(409, `You can have up to ${MAX_PRODUCTS} products. Remove some first.`);
  }
}

export async function createProduct(bid: string, input: ProductInput): Promise<string> {
  await roomFor(bid, 1);
  const ref = refs.products(bid).doc();
  await ref.create({
    ...input,
    imageUrl: null,
    imagePath: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

export async function updateProduct(bid: string, pid: string, input: ProductInput) {
  try {
    await refs.products(bid).doc(pid).update({ ...input, updatedAt: FieldValue.serverTimestamp() });
  } catch {
    throw new HttpError(404, "That product no longer exists");
  }
}

export async function setAvailable(bid: string, pid: string, available: boolean) {
  try {
    await refs.products(bid).doc(pid).update({ available, updatedAt: FieldValue.serverTimestamp() });
  } catch {
    throw new HttpError(404, "That product no longer exists");
  }
}

/** Import: items with an id update that product, the rest are added. */
export async function saveProducts(
  bid: string,
  items: (ProductInput & { id?: string })[],
): Promise<{ added: number; updated: number }> {
  const existing = new Set((await refs.products(bid).select().get()).docs.map((d) => d.id));
  const updates = items.filter((item) => item.id && existing.has(item.id));
  const additions = items.filter((item) => !item.id || !existing.has(item.id));
  if (existing.size + additions.length > MAX_PRODUCTS) {
    throw new HttpError(
      409,
      `That would make ${existing.size + additions.length} products; the limit is ${MAX_PRODUCTS}.`,
    );
  }

  const now = FieldValue.serverTimestamp();
  // Firestore batches hold up to 500 writes.
  for (let start = 0; start < items.length; start += 450) {
    const batch = db().batch();
    for (const { id, ...input } of [...updates, ...additions].slice(start, start + 450)) {
      if (id && existing.has(id)) {
        batch.update(refs.products(bid).doc(id), { ...input, updatedAt: now });
      } else {
        batch.create(refs.products(bid).doc(), {
          ...input,
          imageUrl: null,
          imagePath: null,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    await batch.commit();
  }
  return { added: additions.length, updated: updates.length };
}

export async function deleteProduct(bid: string, pid: string) {
  const ref = refs.products(bid).doc(pid);
  const product = (await ref.get()).data() as Product | undefined;
  if (!product) return;
  await ref.delete();
  if (product.imagePath) await removeFile(product.imagePath);
}

async function removeFile(path: string) {
  await bucket()
    .file(path)
    .delete({ ignoreNotFound: true })
    .catch((error) => console.error("Photo delete failed", { path }, error));
}

/**
 * Re-encodes the upload, which proves it is an image, keeps it small for mobile data,
 * and strips metadata such as the GPS location phones add to photos.
 */
async function normalise(upload: Buffer): Promise<Buffer> {
  try {
    return await sharp(upload, { failOn: "error", limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new HttpError(415, "That file isn't a photo we can use. Try a JPG or PNG.");
  }
}

export async function setPhoto(bid: string, pid: string, upload: Buffer): Promise<string> {
  const ref = refs.products(bid).doc(pid);
  const before = (await ref.get()).data() as Product | undefined;
  if (!before) throw new HttpError(404, "That product no longer exists");

  const image = await normalise(upload);
  const path = `businesses/${bid}/products/${pid}/${randomUUID()}.jpg`;
  const token = randomUUID();
  await bucket()
    .file(path)
    .save(image, {
      contentType: "image/jpeg",
      resumable: false,
      metadata: {
        // Files are never overwritten (new name each time), so they can be cached for good.
        cacheControl: "public, max-age=31536000, immutable",
        metadata: { firebaseStorageDownloadTokens: token },
      },
    });
  const imageUrl =
    `https://firebasestorage.googleapis.com/v0/b/${bucket().name}/o/` +
    `${encodeURIComponent(path)}?alt=media&token=${token}`;

  try {
    await ref.update({ imageUrl, imagePath: path, updatedAt: FieldValue.serverTimestamp() });
  } catch {
    // Deleted while uploading.
    await removeFile(path);
    throw new HttpError(404, "That product no longer exists");
  }
  if (before.imagePath) await removeFile(before.imagePath);
  return imageUrl;
}

export async function removePhoto(bid: string, pid: string) {
  const ref = refs.products(bid).doc(pid);
  const product = (await ref.get()).data() as Product | undefined;
  if (!product?.imagePath) return;
  await ref.update({ imageUrl: null, imagePath: null, updatedAt: FieldValue.serverTimestamp() });
  await removeFile(product.imagePath);
}
