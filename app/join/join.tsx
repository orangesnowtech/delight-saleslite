"use client";

import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/password-input";
import { Button, ErrorNote, Field, inputClass, Logo } from "@/components/ui";
import { apiFetch, errorText, ownerClient } from "@/lib/client/firebase";
import { useUser } from "@/lib/client/owner";
import { authError } from "../login/login-form";

type Invite = { business: string; name: string; email: string; role: string };

/** Where an invited supervisor or staff member creates their login and joins the business. */
export function Join() {
  const router = useRouter();
  const token = useSearchParams().get("t") ?? "";
  const user = useUser();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [failed, setFailed] = useState("");
  const [hasAccount, setHasAccount] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Set once they confirm; Firebase doesn't announce it, so we check when asked. */
  const [confirmed, setConfirmed] = useState(false);
  const [sentTo, setSentTo] = useState("");

  useEffect(() => {
    fetch(`/api/join?t=${encodeURIComponent(token)}`)
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error ?? "This invite link isn't valid.");
        setInvite(data);
      })
      .catch((cause) => setFailed(errorText(cause)));
  }, [token]);

  // Coming back from the email link: the saved sign-in still says "not confirmed" until refreshed.
  useEffect(() => {
    if (!user || user.isAnonymous || user.emailVerified) return;
    user
      .reload()
      .then(() => {
        if (user.emailVerified) setConfirmed(true);
      })
      .catch(console.error);
  }, [user]);

  async function join() {
    // A fresh token carries the confirmed email to the server.
    await ownerClient().auth.currentUser?.getIdToken(true);
    await apiFetch(ownerClient().auth, "/api/join", { method: "POST", json: { token } });
    router.replace("/inbox");
  }

  /**
   * Emails a confirmation link. Sent once, with no "return to this page" address: that needs the
   * site listed in Firebase, and a refused first try plus an instant retry trips Firebase's
   * sending limit. This page notices by itself when they come back confirmed.
   */
  async function sendConfirmation(account: User) {
    try {
      await sendEmailVerification(account);
    } catch (cause) {
      if ((cause as { code?: string }).code === "auth/too-many-requests") {
        throw new Error(
          "Firebase only sends a few of these emails at a time. Wait a minute, then ask for the email again below.",
        );
      }
      throw cause;
    }
    setSentTo(account.email ?? "");
  }

  // When they come back to this tab after clicking the email link, carry on without a button press.
  useEffect(() => {
    if (!sentTo || confirmed) return;
    let checking = false;
    const check = async () => {
      const account = ownerClient().auth.currentUser;
      if (checking || document.visibilityState !== "visible" || !account) return;
      checking = true;
      try {
        await account.reload();
        if (account.emailVerified) {
          setConfirmed(true);
          setBusy(true);
          await join();
        }
      } catch (cause) {
        setError(authError(cause));
        setBusy(false);
      } finally {
        checking = false;
      }
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
    // join only reads the token and router, which don't change while this page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sentTo, confirmed]);

  async function checkConfirmed() {
    const account = ownerClient().auth.currentUser;
    if (!account) return;
    await account.reload();
    if (!account.emailVerified) {
      throw new Error("Not confirmed yet. Open the link in the email, then press this again.");
    }
    setConfirmed(true);
    await join();
  }

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      // Expected steps ("not confirmed yet") are shown, not logged; only surprises are logged.
      if (!(cause instanceof Error) || "code" in cause) console.error(cause);
      setError(authError(cause));
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!invite) return;
    const { auth } = ownerClient();
    run(async () => {
      let account: User;
      if (hasAccount) account = (await signInWithEmailAndPassword(auth, invite.email, password)).user;
      else {
        try {
          account = (await createUserWithEmailAndPassword(auth, invite.email, password)).user;
        } catch (cause) {
          // They already have a login with this email: ask for that password instead.
          if ((cause as { code?: string }).code === "auth/email-already-in-use") {
            setHasAccount(true);
            throw new Error("You already have an account with this email. Enter its password.");
          }
          throw cause;
        }
      }
      if (account.emailVerified) await join();
      else {
        // The login exists now; if the email can't go yet, they can ask again from this page.
        await sendConfirmation(account).finally(() => setBusy(false));
      }
    });
  }

  const card = "w-full max-w-sm space-y-5 rounded-2xl border border-line bg-white p-8";

  if (failed) {
    return (
      <div className={card}>
        <Logo />
        <h1 className="text-xl font-bold">This invite can&apos;t be used</h1>
        <p className="text-sm text-neutral-600">{failed}</p>
      </div>
    );
  }
  if (!invite || user === undefined) return <p className="text-sm text-neutral-500">Loading…</p>;

  const header = (
    <>
      <Logo />
      <div className="space-y-1">
        <h1 className="text-xl font-bold">Join {invite.business}</h1>
        <p className="text-sm text-neutral-600">
          {invite.name}, you&apos;ve been invited as <strong>{invite.role.toLowerCase()}</strong> to
          answer {invite.business}&apos;s customers.
        </p>
      </div>
    </>
  );

  // Already signed in (e.g. they made the account and came back).
  if (user && !user.isAnonymous) {
    const matches = user.email?.toLowerCase() === invite.email;
    const verified = user.emailVerified || confirmed;
    return (
      <div className={card}>
        {header}
        {matches && !verified ? (
          <div className="space-y-3">
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {sentTo
                ? `We've emailed a confirmation link to ${sentTo}. Open it (check spam too), then come back to this page and it carries on by itself. Or just sign in at ${window.location.origin}/login.`
                : `Confirm ${invite.email} is yours before joining. We'll email you a link.`}
            </p>
            {sentTo ? (
              <Button className="w-full" disabled={busy} onClick={() => run(checkConfirmed)}>
                {busy ? "Checking…" : "I've confirmed my email"}
              </Button>
            ) : null}
            <Button
              variant={sentTo ? "ghost" : "primary"}
              className="w-full"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await sendConfirmation(user);
                  setBusy(false);
                })
              }
            >
              {sentTo ? "Send the email again" : "Email me the link"}
            </Button>
          </div>
        ) : matches ? (
          <Button className="w-full" disabled={busy} onClick={() => run(join)}>
            {busy ? "Joining…" : `Join ${invite.business}`}
          </Button>
        ) : (
          <p className="text-sm text-neutral-600">
            You&apos;re signed in as {user.email}, but this invite is for {invite.email}.
          </p>
        )}
        <ErrorNote>{error}</ErrorNote>
        <button
          type="button"
          className="text-sm text-neutral-500 hover:text-brand"
          onClick={() => signOut(ownerClient().auth)}
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={card}>
      {header}
      <Field label="Email">
        <input readOnly className={`${inputClass} bg-panel`} value={invite.email} />
      </Field>
      <Field
        label={hasAccount ? "Your password" : "Choose a password"}
        hint={hasAccount ? undefined : "At least 6 characters."}
      >
        <PasswordInput
          required
          minLength={6}
          autoComplete={hasAccount ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" disabled={busy} className="w-full">
        {busy ? "Joining…" : hasAccount ? "Sign in and join" : "Create login and join"}
      </Button>
      <button
        type="button"
        className="text-sm font-semibold hover:text-brand"
        onClick={() => setHasAccount(!hasAccount)}
      >
        {hasAccount ? "I need a new login" : "I already have a login"}
      </button>
    </form>
  );
}
