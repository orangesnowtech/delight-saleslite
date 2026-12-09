import type { Metadata } from "next";
import { Inbox } from "./inbox";

export const metadata: Metadata = { title: "Inbox" };

// Waits for the browser's sign-in state (see ../shell.tsx), so it can't render instantly.
export const instant = false;

export default function InboxPage() {
  return <Inbox />;
}
