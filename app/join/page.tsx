import type { Metadata } from "next";
import { Suspense } from "react";
import { Join } from "./join";

export const metadata: Metadata = { title: "Join your team" };

export default function JoinPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-panel p-6">
      <Suspense>
        <Join />
      </Suspense>
    </main>
  );
}
