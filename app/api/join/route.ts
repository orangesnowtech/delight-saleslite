import { z } from "zod";
import { HttpError, readJson, requireUser, respond } from "@/lib/server/http";
import { acceptInvite, describeInvite } from "@/lib/server/team";

const tokenSchema = z.string().min(10).max(300);

/** Who invited whom, shown on the join page before signing in. */
export function GET(request: Request) {
  return respond(async () => {
    const token = tokenSchema.safeParse(new URL(request.url).searchParams.get("t"));
    if (!token.success) throw new HttpError(404, "This invite link isn't valid. Ask for a new one.");
    return describeInvite(token.data);
  });
}

export function POST(request: Request) {
  return respond(async () => {
    const user = await requireUser(request);
    if (user.firebase.sign_in_provider === "anonymous") {
      throw new HttpError(403, "Please create an account first");
    }
    const { token } = await readJson(request, z.object({ token: tokenSchema }));
    return acceptInvite(token, user);
  });
}
