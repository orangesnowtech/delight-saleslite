import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { refs } from "@/lib/server/firebase";
import { readJson, requireMember, respond, safeId } from "@/lib/server/http";

type Context = RouteContext<"/api/businesses/[bid]/directives">;

export function POST(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid } = await params;
    const { sender } = await requireMember(request, bid, "steer");
    const { text } = await readJson(
      request,
      z.object({ text: z.string().trim().min(1).max(1000) }),
    );
    await refs.directives(bid).add({ text, by: sender, createdAt: FieldValue.serverTimestamp() });
  });
}

export function DELETE(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid } = await params;
    await requireMember(request, bid, "steer");
    const { id } = await readJson(request, z.object({ id: z.string() }));
    await refs.directives(bid).doc(safeId(id)).delete();
  });
}
