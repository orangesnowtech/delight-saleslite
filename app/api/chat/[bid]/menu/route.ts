import { HttpError, respond, safeId } from "@/lib/server/http";
import { refs } from "@/lib/server/firebase";
import { menu } from "@/lib/server/orders";

/** In-stock products for the chat's menu. Public, like the cards the AI shows. */
export function GET(_request: Request, { params }: RouteContext<"/api/chat/[bid]/menu">) {
  return respond(async () => {
    const bid = safeId((await params).bid);
    if (!(await refs.business(bid).get()).exists) throw new HttpError(404, "This chat doesn't exist");
    return { items: await menu(bid) };
  });
}
