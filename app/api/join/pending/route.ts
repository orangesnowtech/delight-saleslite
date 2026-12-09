import { HttpError, requireUser, respond } from "@/lib/server/http";
import { joinPending } from "@/lib/server/team";

/** Signed in with no business: join the team that invited this email, if there is one. */
export function POST(request: Request) {
  return respond(async () => {
    const user = await requireUser(request);
    if (user.firebase.sign_in_provider === "anonymous") {
      throw new HttpError(403, "Please create an account first");
    }
    return joinPending(user);
  });
}
