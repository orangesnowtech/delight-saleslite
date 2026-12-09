import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { refs } from "@/lib/server/firebase";
import { readJson, requireOwner, respond, safeId } from "@/lib/server/http";

type Context = RouteContext<"/api/businesses/[bid]/directives">;

export function POST(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid } = await params;
    await requireOwner(request, bid);
    const { text } = await readJson(
      request,
      z.object({ text: z.string().trim().min(1).max(1000) }),
    );
    await refs.directives(bid).add({ text, createdAt: FieldValue.serverTimestamp() });
  });
}

export function DELETE(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid } = await params;
    await requireOwner(request, bid);
    const { id } = await readJson(request, z.object({ id: z.string() }));
    await refs.directives(bid).doc(safeId(id)).delete();
  });
}
