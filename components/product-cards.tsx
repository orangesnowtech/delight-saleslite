import Image from "next/image";
import { formatPrice } from "@/lib/money";
import type { ProductCard } from "@/lib/types";

/** What a card or menu row needs from the customer's basket. */
export type BasketControls = {
  qty: (id: string) => number;
  add: (product: ProductCard) => void;
  setQty: (id: string, qty: number) => void;
};

/**
 * Products the AI attached to a reply. Ones with photos get a picture card; others a compact one.
 * With a basket (the customer's chat), each card gets Add and quantity buttons.
 */
export function ProductCards({
  products,
  basket,
  onAdd,
  asking,
  onQty,
}: {
  products: ProductCard[];
  basket?: BasketControls;
  /** Replaces a plain add, e.g. to also tell the AI. */
  onAdd?: (product: ProductCard) => void;
  /** Products waiting for the customer to say how many. */
  asking?: Set<string>;
  onQty?: (product: ProductCard, qty: number) => void;
}) {
  return (
    <div className="flex max-w-full items-start gap-2 overflow-x-auto pb-1">
      {products.map((product) => {
        const inBasket = basket?.qty(product.id) ?? 0;
        return (
          <div
            key={product.id}
            className={`w-36 shrink-0 overflow-hidden rounded-xl border bg-white text-ink ${
              inBasket ? "border-green-600" : "border-line"
            }`}
          >
            {product.imageUrl && (
              <div className="relative aspect-square bg-panel">
                <Image
                  src={product.imageUrl}
                  alt={product.name}
                  fill
                  sizes="144px"
                  className="object-cover"
                />
              </div>
            )}
            <div className="space-y-0.5 p-2">
              <span className="line-clamp-2 block text-xs font-semibold">{product.name}</span>
              <span className="block text-xs text-neutral-600">{formatPrice(product.price)}</span>
              {basket && (
                <div className="pt-1">
                  {asking?.has(product.id) && onQty ? (
                    <HowMany product={product} onQty={onQty} />
                  ) : (
                    <AddButton product={product} basket={basket} onAdd={onAdd} />
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Right after Add: one tap to say how many. */
function HowMany({
  product,
  onQty,
}: {
  product: ProductCard;
  onQty: (product: ProductCard, qty: number) => void;
}) {
  return (
    <div className="space-y-1">
      <span className="block text-xs font-semibold">How many?</span>
      <div className="grid grid-cols-3 gap-1">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} ${product.name}`}
            onClick={() => onQty(product, n)}
            className="rounded-md border border-brand py-1 text-xs font-semibold text-brand hover:bg-brand hover:text-white"
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Add", or once in the basket, − qty + so the customer can change their mind. */
export function AddButton({
  product,
  basket,
  onAdd,
}: {
  product: ProductCard;
  basket: BasketControls;
  onAdd?: (product: ProductCard) => void;
}) {
  const qty = basket.qty(product.id);
  if (!qty) {
    return (
      <button
        type="button"
        onClick={() => (onAdd ? onAdd(product) : basket.add(product))}
        className="w-full rounded-md bg-brand px-3 py-1 text-xs font-semibold text-white"
        aria-label={`Add ${product.name} to basket`}
      >
        Add
      </button>
    );
  }
  return (
    <div className="flex w-full items-center justify-between rounded-md bg-green-50 text-xs font-semibold text-green-900">
      <button
        type="button"
        className="px-3 py-1"
        aria-label={`One less ${product.name}`}
        onClick={() => basket.setQty(product.id, qty - 1)}
      >
        −
      </button>
      <span aria-label={`${qty} ${product.name} in basket`}>{qty}</span>
      <button
        type="button"
        className="px-3 py-1"
        aria-label={`One more ${product.name}`}
        onClick={() => basket.setQty(product.id, qty + 1)}
      >
        +
      </button>
    </div>
  );
}
