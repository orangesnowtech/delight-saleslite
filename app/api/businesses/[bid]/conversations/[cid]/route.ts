import * as engine from "@/lib/server/engine";
import { readJson, requireOwner, respond, safeId } from "@/lib/server/http";
import { conversationActionSchema } from "@/lib/types";

type Context = RouteContext<"/api/businesses/[bid]/conversations/[cid]">;

export function POST(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, cid: rawCid } = await params;
    const business = await requireOwner(request, bid);
    const cid = safeId(rawCid);
    const input = await readJson(request, conversationActionSchema);
    switch (input.action) {
      case "whisper":
        return engine.whisper(bid, cid, business, input.text, input.remember);
      case "send":
        return engine.sendAsOwner(bid, cid, input.text);
      case "takeover":
        return engine.takeOver(bid, cid);
      case "handback":
        return engine.handBack(bid, cid);
      case "dismiss":
        return engine.dismissAttention(bid, cid);
      case "read":
        return engine.markRead(bid, cid);
    }
  });
}
