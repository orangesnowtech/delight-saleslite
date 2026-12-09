import { readQuestionnaire } from "@/lib/server/ai";
import { HttpError, requireMember, respond } from "@/lib/server/http";
import { consumeAiCall } from "@/lib/server/limits";
import { isDocument, readFile } from "@/lib/server/uploads";
import type { Questionnaire } from "@/lib/types";

/**
 * Reads a filled questionnaire and returns the answers for the Setup form.
 * Nothing is saved here: the owner checks the form and saves it themselves.
 */
export function POST(request: Request, { params }: RouteContext<"/api/businesses/[bid]/questionnaire">) {
  return respond(async (): Promise<Questionnaire> => {
    const { bid } = await params;
    await requireMember(request, bid, "setup");
    const file = await readFile(request, { maxBytes: 10 * 1024 * 1024, allowed: isDocument });
    if (!(await consumeAiCall(bid))) {
      throw new HttpError(429, "You've reached today's AI limit. Try again tomorrow.");
    }
    try {
      return await readQuestionnaire(file);
    } catch (error) {
      console.error("Questionnaire import failed", { bid, mimeType: file.mimeType }, error);
      throw new HttpError(502, "We couldn't read that file. Try a PDF or a clearer photo.");
    }
  });
}
