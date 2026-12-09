import { refs } from "@/lib/server/firebase";
import { HttpError, requireMember, safeId } from "@/lib/server/http";
import { serveAttachment } from "@/lib/server/receipts";
import type { Message } from "@/lib/types";

type Context = RouteContext<"/api/businesses/[bid]/conversations/[cid]/files/[mid]">;

/** A file a customer sent, for the business owner. */
export async function GET(request: Request, { params }: Context) {
  try {
    const { bid, cid, mid } = await params;
    await requireMember(request, bid);
    const message = (
      await refs.messages(bid, safeId(cid)).doc(safeId(mid)).get()
    ).data() as Message | undefined;
    return await serveAttachment(message?.attachment);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    return new Response(null, { status });
  }
}
