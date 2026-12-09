import "server-only";
import { z } from "zod";
import { formatPrice } from "@/lib/money";
import type { basketSchema, MenuItem, Order, OrderLine } from "@/lib/types";
import { HttpError } from "./http";
import { listProducts } from "./products";

/** What customers can browse on the chat's menu: products in stock. */
export async function menu(bid: string): Promise<MenuItem[]> {
  return (await listProducts(bid))
    .filter((p) => p.available)
    .map(({ id, name, price, imageUrl, category, details }) => ({
      id,
      name,
      price,
      imageUrl,
      category,
      details,
    }));
}

/**
 * Prices a basket from the product list, never from what the browser sent, so a total can't
 * be wrong or tampered with. Refuses items that have gone out of stock or been removed.
 */
export async function priceBasket(
  bid: string,
  basket: z.infer<typeof basketSchema>,
): Promise<{ order: Order; text: string }> {
  const products = await listProducts(bid);
  // The same product twice (e.g. two taps from different cards) becomes one line.
  const quantities = new Map<string, number>();
  for (const { productId, qty } of basket) {
    quantities.set(productId, Math.min(99, (quantities.get(productId) ?? 0) + qty));
  }

  const lines: OrderLine[] = [];
  const gone: string[] = [];
  for (const [productId, qty] of quantities) {
    const product = products.find((p) => p.id === productId);
    if (!product || !product.available) {
      gone.push(product?.name ?? "An item");
      continue;
    }
    lines.push({ productId, name: product.name, price: product.price, qty });
  }
  if (gone.length) {
    throw new HttpError(
      409,
      `${gone.join(", ")} ${gone.length === 1 ? "isn't" : "aren't"} available any more. Remove ${gone.length === 1 ? "it" : "them"} from your basket and send again.`,
    );
  }

  const total = lines.reduce((sum, l) => sum + (l.price ?? 0) * l.qty, 0);
  const unpriced = lines.filter((l) => l.price === null).length;
  const order: Order = { lines, total, unpriced };

  const text = [
    "🛒 My order:",
    ...lines.map(
      (l) => `${l.qty} × ${l.name}: ${l.price === null ? "price on request" : formatPrice(l.price * l.qty)}`,
    ),
    `Total: ${formatPrice(total)}${unpriced ? " plus items priced on request" : ""}`,
  ].join("\n");
  return { order, text };
}
