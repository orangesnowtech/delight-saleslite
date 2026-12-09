import "server-only";
import sharp from "sharp";
import type { Attachment } from "@/lib/types";
import { bucket } from "./firebase";
import { HttpError } from "./http";
import type { Upload } from "./uploads";

export const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;

/**
 * Stores a file a customer sent (usually proof of payment). These hold personal and
 * financial details, so unlike product photos they get no public link: they are only
 * ever streamed through the API to that customer or the business owner.
 */
export async function storeReceipt(
  bid: string,
  cid: string,
  messageId: string,
  upload: Upload,
): Promise<{ attachment: Attachment; stored: Upload }> {
  let data: Buffer;
  let kind: Attachment["kind"];
  if (upload.mimeType === "application/pdf") {
    if (upload.data.subarray(0, 5).toString("latin1") !== "%PDF-") {
      throw new HttpError(415, "That PDF looks damaged. Try a screenshot instead.");
    }
    data = upload.data;
    kind = "pdf";
  } else {
    try {
      // Re-encoding proves it's an image and strips metadata such as location.
      data = await sharp(upload.data, { failOn: "error", limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 85 })
        .toBuffer();
    } catch {
      throw new HttpError(415, "Send a screenshot, photo or PDF of the receipt.");
    }
    kind = "image";
  }
  const path = `businesses/${bid}/conversations/${cid}/files/${messageId}.${kind === "pdf" ? "pdf" : "jpg"}`;
  const contentType = kind === "pdf" ? "application/pdf" : "image/jpeg";
  await bucket().file(path).save(data, { contentType, resumable: false });
  const name = upload.name.replace(/[^\w .()-]/g, "_").slice(0, 80) || "receipt";
  return { attachment: { kind, name, path }, stored: { data, mimeType: contentType, name } };
}

/** Streams a stored attachment to someone already checked as allowed to see it. */
export async function serveAttachment(attachment: Attachment | undefined): Promise<Response> {
  if (!attachment) throw new HttpError(404, "Not found");
  const [data] = await bucket()
    .file(attachment.path)
    .download()
    .catch(() => {
      throw new HttpError(404, "That file is no longer available");
    });
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": attachment.kind === "pdf" ? "application/pdf" : "image/jpeg",
      "content-disposition": `inline; filename="${attachment.name.replace(/"/g, "")}"`,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
