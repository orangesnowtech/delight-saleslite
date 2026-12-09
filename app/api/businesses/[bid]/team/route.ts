import { readJson, requireMember, respond } from "@/lib/server/http";
import { invite } from "@/lib/server/team";
import { inviteSchema } from "@/lib/types";

/** Invite someone. Returns the token for the link, which the owner sends them. */
export function POST(request: Request, { params }: RouteContext<"/api/businesses/[bid]/team">) {
  return respond(async () => {
    const { bid } = await params;
    await requireMember(request, bid, "setup");
    return invite(bid, await readJson(request, inviteSchema));
  });
}
