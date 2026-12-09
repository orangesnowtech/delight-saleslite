"use client";

import { sendEmailVerification, signOut } from "firebase/auth";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button, ErrorNote, Logo, Notice } from "@/components/ui";
import { errorText, ownerClient } from "@/lib/client/firebase";
import { ownerApi } from "@/lib/client/owner";

type Pending =
  | { status: "none" }
  | { status: "joined" | "unverified" | "expired"; business: string };

/** Asks the server to join a waiting invite. A fresh token carries a just-confirmed email. */
async function fetchPending(): Promise<Pending> {
  const account = ownerClient().auth.currentUser;
  if (!account) return { status: "none" };
  await account.reload();
  await account.getIdToken(true);
  return ownerApi<Pending>("POST", "/api/join/pending");
}

/**
 * Signed in, but not part of any business yet. If a team invited this email, finish joining it
 * here, so new members can just sign in after confirming their email, without the invite link.
 * Otherwise show `fallback` (creating a business of their own).
 */
export function Welcome({ fallback }: { fallback: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [ownBusiness, setOwnBusiness] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const check = useCallback(async () => setPending(await fetchPending()), []);

  useEffect(() => {
    fetchPending()
      .then(setPending)
      .catch((cause) => setError(errorText(cause)));
  }, []);

  // Coming back to this tab after clicking the email link: carry on by itself.
  useEffect(() => {
    if (pending?.status !== "unverified") return;
    const onFocus = () => {
      if (document.visibilityState === "visible") check().catch(console.error);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [pending?.status, check]);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      setError(
        code === "auth/too-many-requests"
          ? "Firebase only sends a few of these emails at a time. Wait a minute, then try again."
          : errorText(cause),
      );
    } finally {
      setBusy(false);
    }
  }

  if (error && !pending) return <Notice>{error}</Notice>;
  if (!pending || pending.status === "joined") return <Notice>Loading…</Notice>;
  if (pending.status === "none" || ownBusiness) return fallback;

  const email = ownerClient().auth.currentUser?.email;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-panel p-6">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-line bg-white p-8">
        <Logo />
        <h1 className="text-xl font-bold">Join {pending.business}</h1>
        {pending.status === "expired" ? (
          <p className="text-sm text-neutral-600">
            Your invite to {pending.business} has expired. Ask them to send you a new link.
          </p>
        ) : (
          <>
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {sent
                ? `We've emailed a new confirmation link to ${email}.`
                : `You've been invited to ${pending.business}. First confirm ${email} is yours: open the confirmation link we email you (check spam too). No email yet? Press “Email me the link”.`}{" "}
              Then come back to this page.
            </p>
            <Button className="w-full" disabled={busy} onClick={() => run(async () => {
              await check();
              const account = ownerClient().auth.currentUser;
              if (account && !account.emailVerified) {
                throw new Error("Not confirmed yet. Open the link in the email, then press this again.");
              }
            })}>
              {busy ? "Checking…" : "I've confirmed my email"}
            </Button>
            <Button
              variant={sent ? "ghost" : "outline"}
              className="w-full"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const account = ownerClient().auth.currentUser;
                  if (account) await sendEmailVerification(account);
                  setSent(true);
                })
              }
            >
              {sent ? "Send the email again" : "Email me the link"}
            </Button>
          </>
        )}
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-between text-sm">
          <button
            type="button"
            className="text-neutral-500 hover:text-brand"
            onClick={() => signOut(ownerClient().auth)}
          >
            Sign out
          </button>
          <button
            type="button"
            className="text-neutral-500 hover:text-brand"
            onClick={() => setOwnBusiness(true)}
          >
            Set up my own business instead
          </button>
        </div>
      </div>
    </main>
  );
}
