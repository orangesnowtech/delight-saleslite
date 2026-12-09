import { z } from "zod";
import { transcribe } from "@/lib/server/ai";
import { receiveMessage } from "@/lib/server/engine";
import { refs } from "@/lib/server/firebase";
import { HttpError, requireUser, respond, safeId } from "@/lib/server/http";
import { admitMessage, consumeAiCall } from "@/lib/server/limits";
import type { Business, PublicBusiness } from "@/lib/types";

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
    if (!length || length > MAX_AUDIO_BYTES + 64 * 1024) {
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
    const audio = form.get("audio");
    const voice = audio instanceof File;
    const content = voice ? await transcribeNote(bid, audio) : text;
    if (!content) throw new HttpError(400, "Please type a message");

    await receiveMessage({ bid, cid, channel: "web", messageId: id, text: content, voice });
  });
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
