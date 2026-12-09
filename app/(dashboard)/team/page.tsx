import type { Metadata } from "next";
import { Team } from "./team";

export const metadata: Metadata = { title: "Team" };

// Waits for the browser's sign-in state (see ../shell.tsx), so it can't render instantly.
export const instant = false;

export default function TeamPage() {
  return <Team />;
}
