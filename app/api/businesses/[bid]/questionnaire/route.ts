import { QUESTIONNAIRE_TYPES, readQuestionnaire } from "@/lib/server/ai";
import { HttpError, requireOwner, respond } from "@/lib/server/http";
import { consumeAiCall } from "@/lib/server/limits";
import type { Questionnaire } from "@/lib/types";

const MAX_BYTES = 10 * 1024 * 1024;

// Browsers sometimes send a blank or generic type for these, so fall back to the extension.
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

/**
 * Reads a filled questionnaire and returns the answers for the Setup form.
 * Nothing is saved here: the owner checks the form and saves it themselves.
 */
export function POST(request: Request, { params }: RouteContext<"/api/businesses/[bid]/questionnaire">) {
  return respond(async (): Promise<Questionnaire> => {
    const { bid } = await params;
    await requireOwner(request, bid);
    const length = Number(request.headers.get("content-length"));
    if (!length || length > MAX_BYTES + 64 * 1024) {
      throw new HttpError(413, "That file is too big. Upload one under 10 MB.");
    }

    const file = (await request.formData()).get("file");
    if (!(file instanceof File) || !file.size) throw new HttpError(400, "Choose a file to upload");
    if (file.size > MAX_BYTES) throw new HttpError(413, "That file is too big. Upload one under 10 MB.");
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    const declared = file.type.split(";")[0];
    const mimeType = QUESTIONNAIRE_TYPES[declared] ? declared : BY_EXTENSION[extension];
    if (!mimeType) {
      throw new HttpError(415, "Upload a PDF, Word or Excel file, or a photo of the form.");
    }

    if (!(await consumeAiCall(bid))) {
      throw new HttpError(429, "You've reached today's AI limit. Try again tomorrow.");
    }
    try {
      return await readQuestionnaire({ data: Buffer.from(await file.arrayBuffer()), mimeType });
    } catch (error) {
      console.error("Questionnaire import failed", { bid, mimeType }, error);
      throw new HttpError(502, "We couldn't read that file. Try a PDF or a clearer photo.");
    }
  });
}
