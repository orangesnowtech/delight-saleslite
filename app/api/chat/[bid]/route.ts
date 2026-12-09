import { z } from "zod";
import { readReceipt, transcribe } from "@/lib/server/ai";
import { receiveMessage } from "@/lib/server/engine";
import { refs } from "@/lib/server/firebase";
import { MAX_RECEIPT_BYTES, storeReceipt } from "@/lib/server/receipts";
import { HttpError, requireUser, respond, safeId } from "@/lib/server/http";
import { admitMessage, consumeAiCall } from "@/lib/server/limits";
import { priceBasket } from "@/lib/server/orders";
import { basketSchema, type Business, type Order, type PublicBusiness, type ReceiptReading } from "@/lib/types";

type Context = RouteContext<"/api/chat/[bid]">;

const MAX_AUDIO_BYTES = 3 * 1024 * 1024;
const AUDIO_TYPES: Record<string, string> = {
  "audio/webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  "audio/mpeg": "audio/mpeg",
  "audio/wav": "audio/wav",
  // Safari records AAC in an MP4 container, which Gemini calls m4a.
  "audio/mp4": "audio/m4a",
};

async function getBusiness(bid: string): Promise<Business> {
  const business = (await refs.business(safeId(bid)).get()).data() as Business | undefined;
  if (!business) throw new HttpError(404, "This chat doesn't exist");
  return business;
}

/** The only business details the public can read. */
export function GET(_request: Request, { params }: Context) {
  return respond(async (): Promise<PublicBusiness> => {
    const { name, assistantName, greeting } = await getBusiness((await params).bid);
    return { name, assistantName, greeting };
  });
}

const fieldsSchema = z.object({
  id: z.uuid(),
  text: z.string().trim().max(2000),
});

export function POST(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid } = await params;
    const visitor = await requireUser(request);
    const length = Number(request.headers.get("content-length"));
    if (!length || length > MAX_RECEIPT_BYTES + 64 * 1024) {
      throw new HttpError(413, "That message is too big");
    }
    await getBusiness(bid);
    const cid = `web_${visitor.uid}`;
    if (!(await admitMessage(bid, cid))) {
      throw new HttpError(429, "You're sending messages very fast. Please wait a moment.");
    }

    const form = await request.formData();
    const { id, text } = fieldsSchema.parse({
      id: form.get("id"),
      text: form.get("text") ?? "",
    });
    const file = form.get("receipt");
    if (file instanceof File) {
      // A retry of a file already stored: don't store or read it twice.
      if ((await refs.messages(bid, cid).doc(id).get()).exists) return;
      const { attachment, receipt } = await receiveFile(bid, cid, id, file);
      await receiveMessage({
        bid,
        cid,
        channel: "web",
        messageId: id,
        text: text || (attachment.kind === "pdf" ? "📎 Sent a PDF" : "📎 Sent a photo"),
        voice: false,
        attachment,
        receipt,
      });
      return;
    }

    const basket = form.get("order");
    if (typeof basket === "string") {
      let items: unknown;
      try {
        items = JSON.parse(basket);
      } catch {
        throw new HttpError(400, "Invalid request");
      }
      const current = ((await refs.conversation(bid, cid).get()).data()?.order as Order | undefined) ?? null;
      const { order, text: orderText, change } = await priceBasket(bid, basketSchema.parse(items), current);
      await receiveMessage({
        bid,
        cid,
        channel: "web",
        messageId: id,
        text: orderText,
        voice: false,
        order,
        orderChange: change,
      });
      return;
    }

    if (form.get("cancelOrder") === "1") {
      const stored = (await refs.conversation(bid, cid).get()).data()?.order as (Order & { at?: unknown }) | undefined;
      const current: Order | undefined = stored && { lines: stored.lines, total: stored.total, unpriced: stored.unpriced, status: stored.status };
      // A retry of a cancel already stored is fine; otherwise there must be an order to cancel.
      const retry = (await refs.messages(bid, cid).doc(id).get()).exists;
      if (!retry && (!current || current.status === "cancelled")) {
        throw new HttpError(409, "There's no order to cancel.");
      }
      await receiveMessage({
        bid,
        cid,
        channel: "web",
        messageId: id,
        text: "❌ Please cancel my order.",
        voice: false,
        ...(current ? { order: { ...current, status: "cancelled" as const }, orderChange: "cancelled" as const } : {}),
      });
      return;
    }

    const audio = form.get("audio");
    const voice = audio instanceof File;
    if (voice && audio.size > MAX_AUDIO_BYTES) throw new HttpError(413, "That voice note is too long");
    const content = voice ? await transcribeNote(bid, audio) : text;
    if (!content) throw new HttpError(400, "Please type a message");

    await receiveMessage({ bid, cid, channel: "web", messageId: id, text: content, voice });
  });
}

const FILE_TYPES: Record<string, string> = {
  "application/pdf": "application/pdf",
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/heic": "image/heic",
  "image/heif": "image/heif",
};

async function receiveFile(bid: string, cid: string, id: string, file: File) {
  const mimeType = FILE_TYPES[file.type.split(";")[0]] ?? (/\.pdf$/i.test(file.name) ? "application/pdf" : "");
  if (!mimeType) throw new HttpError(415, "Send a screenshot, photo or PDF of the receipt.");
  if (file.size > MAX_RECEIPT_BYTES) throw new HttpError(413, "That file is too big. Send one under 8 MB.");
  const { attachment, stored } = await storeReceipt(bid, cid, id, {
    data: Buffer.from(await file.arrayBuffer()),
    mimeType,
    name: file.name,
  });
  // Reading it is a convenience for the owner; the file is kept even if this fails.
  let receipt: ReceiptReading | null = null;
  if (await consumeAiCall(bid)) {
    receipt = await readReceipt(stored).catch((error) => {
      console.error("Receipt reading failed", { bid }, error);
      return null;
    });
  }
  return { attachment, receipt };
}

async function transcribeNote(bid: string, audio: File): Promise<string> {
  const mimeType = AUDIO_TYPES[audio.type.split(";")[0]];
  if (!mimeType) throw new HttpError(415, "That voice note format isn't supported");
  if (audio.size > MAX_AUDIO_BYTES) throw new HttpError(413, "That voice note is too long");
  const unavailable = "We couldn't listen to that voice note. Please type your message.";
  if (!(await consumeAiCall(bid))) throw new HttpError(503, unavailable);
  let transcript: string;
  try {
    const base64 = Buffer.from(await audio.arrayBuffer()).toString("base64");
    transcript = await transcribe(base64, mimeType);
  } catch (error) {
    console.error("Transcription failed", { bid }, error);
    throw new HttpError(503, unavailable);
  }
  if (!transcript) throw new HttpError(422, "We couldn't hear that clearly. Please try again.");
  return transcript;
}
