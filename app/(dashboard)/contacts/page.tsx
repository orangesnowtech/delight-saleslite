import type { Metadata } from "next";
import { Contacts } from "./contacts";

export const metadata: Metadata = { title: "Contacts" };

// Waits for the browser's sign-in state (see ../shell.tsx), so it can't render instantly.
export const instant = false;

export default function ContactsPage() {
  return <Contacts />;
}
