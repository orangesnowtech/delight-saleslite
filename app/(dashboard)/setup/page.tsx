import type { Metadata } from "next";
import { Setup } from "./setup";

export const metadata: Metadata = { title: "Setup" };

// Waits for the browser's sign-in state (see ../shell.tsx), so it can't render instantly.
export const instant = false;

export default function SetupPage() {
  return <Setup />;
}
