import { z } from "zod";
import { readJson, requireMember, respond } from "@/lib/server/http";
import { changeRole, removeMember, renewInvite } from "@/lib/server/team";
import { inviteSchema } from "@/lib/types";

type Context = RouteContext<"/api/businesses/[bid]/team/[id]">;

const changeSchema = z.union([
  z.object({ role: inviteSchema.shape.role }),
  z.object({ renew: z.literal(true) }),
]);

export function PATCH(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, id } = await params;
    await requireMember(request, bid, "setup");
    const change = await readJson(request, changeSchema);
    if ("renew" in change) return renewInvite(bid, id);
    await changeRole(bid, id, change.role);
  });
}

export function DELETE(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, id } = await params;
    await requireMember(request, bid, "setup");
    await removeMember(bid, id);
  });
}
