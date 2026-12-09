import * as engine from "@/lib/server/engine";
import { HttpError, readJson, requireMember, respond, safeId } from "@/lib/server/http";
import { can, conversationActionSchema } from "@/lib/types";

type Context = RouteContext<"/api/businesses/[bid]/conversations/[cid]">;

export function POST(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, cid: rawCid } = await params;
    const { business, role, sender } = await requireMember(request, bid);
    const cid = safeId(rawCid);
    const input = await readJson(request, conversationActionSchema);
    switch (input.action) {
      case "whisper":
        // "Remember for every customer" is a standing instruction, which is Steer.
        if (input.remember && !can(role, "steer")) {
          throw new HttpError(403, "Only the owner or a supervisor can add standing instructions.");
        }
        return engine.whisper(bid, cid, business, input.text, input.remember, sender);
      case "send":
        return engine.sendAsOwner(bid, cid, input.text, sender);
      case "takeover":
        return engine.takeOver(bid, cid);
      case "handback":
        return engine.handBack(bid, cid);
      case "dismiss":
        return engine.dismissAttention(bid, cid, sender);
      case "read":
        return engine.markRead(bid, cid);
    }
  });
}
