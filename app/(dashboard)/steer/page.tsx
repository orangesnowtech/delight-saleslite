import type { Metadata } from "next";
import { Steer } from "./steer";

export const metadata: Metadata = { title: "Steer" };

// Waits for the browser's sign-in state (see ../shell.tsx), so it can't render instantly.
export const instant = false;

export default function SteerPage() {
  return <Steer />;
}
