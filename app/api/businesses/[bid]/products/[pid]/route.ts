import { readJson, requireOwner, respond, safeId } from "@/lib/server/http";
import { deleteProduct, updateProduct } from "@/lib/server/products";
import { productSchema } from "@/lib/types";

type Context = RouteContext<"/api/businesses/[bid]/products/[pid]">;

export function PUT(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, pid } = await params;
    await requireOwner(request, bid);
    await updateProduct(bid, safeId(pid), await readJson(request, productSchema));
  });
}

export function DELETE(request: Request, { params }: Context) {
  return respond(async () => {
    const { bid, pid } = await params;
    await requireOwner(request, bid);
    await deleteProduct(bid, safeId(pid));
  });
}
