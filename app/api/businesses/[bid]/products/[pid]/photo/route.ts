import { requireMember, respond, safeId } from "@/lib/server/http";
import { removePhoto, setPhoto } from "@/lib/server/products";
import { readFile } from "@/lib/server/uploads";

type Context = RouteContext<"/api/businesses/[bid]/products/[pid]/photo">;

/** Browsers shrink photos before upload; this limit allows for ones that couldn't. */
const MAX_BYTES = 8 * 1024 * 1024;

export function POST(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, pid } = await params;
    await requireMember(request, bid, "editProducts");
    const { data } = await readFile(request, {
      maxBytes: MAX_BYTES,
      allowed: (type) => type.startsWith("image/"),
      rejected: "Upload a photo: JPG, PNG or WebP.",
    });
    return { imageUrl: await setPhoto(bid, safeId(pid), data) };
  });
}

export function DELETE(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, pid } = await params;
    await requireMember(request, bid, "editProducts");
    await removePhoto(bid, safeId(pid));
  });
}
