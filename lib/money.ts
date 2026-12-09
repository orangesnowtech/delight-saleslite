export const formatPrice = (price: number | null) =>
  price === null ? "Price on request" : `₦${price.toLocaleString("en-NG")}`;
