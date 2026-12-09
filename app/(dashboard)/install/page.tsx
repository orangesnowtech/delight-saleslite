import type { Metadata } from "next";
import { Install } from "./install";

export const metadata: Metadata = { title: "Install" };

// Waits for the browser's sign-in state (see ../shell.tsx), so it can't render instantly.
export const instant = false;

export default function InstallPage() {
  return <Install />;
}
