import "server-only";
import { HttpError } from "./http";

/** Document formats Gemini reads natively, keyed by MIME type. */
export const DOCUMENT_TYPES: Record<string, "document" | "image" | "text"> = {
  "application/pdf": "document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document",
  "application/msword": "document",
  "application/vnd.oasis.opendocument.text": "document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "document",
  "application/vnd.ms-excel": "document",
  "text/csv": "document",
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/heic": "image",
  "image/heif": "image",
  "text/plain": "text",
  "text/markdown": "text",
};

// Browsers often send a blank or generic type for these, so fall back to the extension.
const BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  odt: "application/vnd.oasis.opendocument.text",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  txt: "text/plain",
  md: "text/markdown",
};

export type Upload = { data: Buffer; mimeType: string; name: string };

/** Reads the "file" field of a multipart request, enforcing a size limit. */
export async function readFile(
  request: Request,
  {
    maxBytes,
    allowed,
    rejected = "Upload a PDF, Word or Excel file, or a photo.",
  }: { maxBytes: number; allowed?: (mimeType: string) => boolean; rejected?: string },
): Promise<Upload> {
  const tooBig = `That file is too big. Upload one under ${Math.round(maxBytes / 1024 / 1024)} MB.`;
  const length = Number(request.headers.get("content-length"));
  if (!length || length > maxBytes + 64 * 1024) throw new HttpError(413, tooBig);

  const file = (await request.formData()).get("file");
  if (!(file instanceof File) || !file.size) throw new HttpError(400, "Choose a file to upload");
  if (file.size > maxBytes) throw new HttpError(413, tooBig);

  const declared = file.type.split(";")[0];
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mimeType = (DOCUMENT_TYPES[declared] ? declared : BY_EXTENSION[extension]) ?? declared;
  if (allowed && !allowed(mimeType)) {
    throw new HttpError(415, rejected);
  }
  return { data: Buffer.from(await file.arrayBuffer()), mimeType, name: file.name };
}

export const isDocument = (mimeType: string) => mimeType in DOCUMENT_TYPES;
