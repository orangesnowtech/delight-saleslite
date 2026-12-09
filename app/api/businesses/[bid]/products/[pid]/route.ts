import { readJson, requireMember, respond, safeId } from "@/lib/server/http";
import { deleteProduct, setAvailable, updateProduct } from "@/lib/server/products";
import { can, productSchema } from "@/lib/types";

type Context = RouteContext<"/api/businesses/[bid]/products/[pid]">;

export function PUT(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, pid } = await params;
    const { role } = await requireMember(request, bid);
    const input = await readJson(request, productSchema);
    // Staff can only mark things in or out of stock; everything else they send is ignored.
    if (can(role, "editProducts")) await updateProduct(bid, safeId(pid), input);
    else await setAvailable(bid, safeId(pid), input.available);
  });
}

export function DELETE(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, pid } = await params;
    await requireMember(request, bid, "editProducts");
    await deleteProduct(bid, safeId(pid));
  });
}
