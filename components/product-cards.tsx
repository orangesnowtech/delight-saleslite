import Image from "next/image";
import { formatPrice } from "@/lib/money";
import type { ProductCard } from "@/lib/types";

/** Products the AI attached to a reply. Ones with photos get a picture card; others a compact one. */
export function ProductCards({ products }: { products: ProductCard[] }) {
  return (
    <div className="flex max-w-full items-start gap-2 overflow-x-auto pb-1">
      {products.map((product) =>
        product.imageUrl ? (
          <figure
            key={product.id}
            className="w-36 shrink-0 overflow-hidden rounded-xl border border-line bg-white text-ink"
          >
            <div className="relative aspect-square bg-panel">
              <Image
                src={product.imageUrl}
                alt={product.name}
                fill
                sizes="144px"
                className="object-cover"
              />
            </div>
            <figcaption className="space-y-0.5 p-2">
              <span className="line-clamp-2 block text-xs font-semibold">{product.name}</span>
              <span className="block text-xs text-neutral-600">{formatPrice(product.price)}</span>
            </figcaption>
          </figure>
        ) : (
          <div
            key={product.id}
            className="w-36 shrink-0 space-y-0.5 rounded-xl border border-line bg-white p-2 text-ink"
          >
            <span className="line-clamp-2 block text-xs font-semibold">{product.name}</span>
            <span className="block text-xs text-neutral-600">{formatPrice(product.price)}</span>
          </div>
        ),
      )}
    </div>
  );
}
