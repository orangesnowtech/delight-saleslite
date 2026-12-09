import { refs } from "@/lib/server/firebase";
import { readJson, requireMember, respond } from "@/lib/server/http";
import { settingsSchema } from "@/lib/types";

export function PUT(request: Request, { params }: RouteContext<"/api/businesses/[bid]">) {
  return respond(async () => {
    const { bid } = await params;
    await requireMember(request, bid, "setup");
    await refs.business(bid).update(await readJson(request, settingsSchema));
  });
}
