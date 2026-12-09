import type { Metadata } from "next";
import { Products } from "./products";

export const metadata: Metadata = { title: "Products" };

// Waits for the browser's sign-in state (see ../shell.tsx), so it can't render instantly.
export const instant = false;

export default function ProductsPage() {
  return <Products />;
}
