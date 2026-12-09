import { readCatalogue } from "@/lib/server/ai";
import { HttpError, requireMember, respond } from "@/lib/server/http";
import { consumeAiCall } from "@/lib/server/limits";
import { isDocument, readFile } from "@/lib/server/uploads";
import type { ExtractedProduct } from "@/lib/types";

/**
 * Reads a menu, price list or catalogue and returns the products found.
 * Nothing is saved here: the owner ticks what to keep, then it goes to ../batch.
 */
export function POST(request: Request, { params }: RouteContext<"/api/businesses/[bid]/products/import">) {
  return respond(async (): Promise<{ products: ExtractedProduct[] }> => {
    const { bid } = await params;
    await requireMember(request, bid, "editProducts");
    const file = await readFile(request, { maxBytes: 15 * 1024 * 1024, allowed: isDocument });
    if (!(await consumeAiCall(bid))) {
      throw new HttpError(429, "You've reached today's AI limit. Try again tomorrow.");
    }
    try {
      return { products: await readCatalogue(file) };
    } catch (error) {
      console.error("Catalogue import failed", { bid, mimeType: file.mimeType }, error);
      throw new HttpError(502, "We couldn't read that file. Try a PDF or a clearer photo.");
    }
  });
}
