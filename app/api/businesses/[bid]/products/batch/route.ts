import { readJson, requireMember, respond } from "@/lib/server/http";
import { saveProducts } from "@/lib/server/products";
import { productBatchSchema } from "@/lib/types";

/** Save the products the owner ticked after an import. */
export function POST(request: Request, { params }: RouteContext<"/api/businesses/[bid]/products/batch">) {
  return respond(async () => {
    const { bid } = await params;
    await requireMember(request, bid, "editProducts");
    const { items } = await readJson(request, productBatchSchema);
    return saveProducts(bid, items);
  });
}
