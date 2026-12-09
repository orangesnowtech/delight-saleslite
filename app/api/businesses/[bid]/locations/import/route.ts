import { readLocations } from "@/lib/server/ai";
import { HttpError, requireMember, respond } from "@/lib/server/http";
import { consumeAiCall } from "@/lib/server/limits";
import { isDocument, readFile } from "@/lib/server/uploads";
import type { ExtractedLocation } from "@/lib/types";

/** Reads a list of store locations. Nothing is saved: they fill the Setup form for review. */
export function POST(request: Request, { params }: RouteContext<"/api/businesses/[bid]/locations/import">) {
  return respond(async (): Promise<{ locations: ExtractedLocation[] }> => {
    const { bid } = await params;
    await requireMember(request, bid, "setup");
    const file = await readFile(request, { maxBytes: 10 * 1024 * 1024, allowed: isDocument });
    if (!(await consumeAiCall(bid))) {
      throw new HttpError(429, "You've reached today's AI limit. Try again tomorrow.");
    }
    try {
      return { locations: await readLocations(file) };
    } catch (error) {
      console.error("Locations import failed", { bid, mimeType: file.mimeType }, error);
      throw new HttpError(502, "We couldn't read that file. Try a PDF, spreadsheet or clearer photo.");
    }
  });
}
