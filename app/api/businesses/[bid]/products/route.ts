import { readJson, requireMember, respond } from "@/lib/server/http";
import { createProduct } from "@/lib/server/products";
import { productSchema } from "@/lib/types";

/** Add one product. */
export function POST(request: Request, { params }: RouteContext<"/api/businesses/[bid]/products">) {
  return respond(async () => {
    const { bid } = await params;
    await requireMember(request, bid, "editProducts");
    return { id: await createProduct(bid, await readJson(request, productSchema)) };
  });
}
