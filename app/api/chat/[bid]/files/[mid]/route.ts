import { refs } from "@/lib/server/firebase";
import { HttpError, requireUser, safeId } from "@/lib/server/http";
import { serveAttachment } from "@/lib/server/receipts";
import type { Message } from "@/lib/types";

/** A file the customer sent, back to that same customer only. */
export async function GET(request: Request, { params }: RouteContext<"/api/chat/[bid]/files/[mid]">) {
  try {
    const { bid, mid } = await params;
    const visitor = await requireUser(request);
    const message = (
      await refs.messages(safeId(bid), `web_${visitor.uid}`).doc(safeId(mid)).get()
    ).data() as Message | undefined;
    return await serveAttachment(message?.attachment);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    return new Response(null, { status });
  }
}
