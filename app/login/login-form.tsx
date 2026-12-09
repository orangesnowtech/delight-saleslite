"use client";

import { FirebaseError } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from "firebase/auth";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/password-input";
import { Button, ErrorNote, Field, inputClass, Logo } from "@/components/ui";
import { errorText, ownerClient } from "@/lib/client/firebase";
import { useUser } from "@/lib/client/owner";

const MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "That email or password isn't right.",
  "auth/user-not-found": "That email or password isn't right.",
  "auth/wrong-password": "That email or password isn't right.",
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/email-already-in-use": "You already have an account. Sign in instead.",
  "auth/weak-password": "Use a password of at least 6 characters.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
};

/** Plain-words message for a Firebase sign-in error. */
export function authError(cause: unknown) {
  if (cause instanceof FirebaseError) {
    return MESSAGES[cause.code] ?? "Something went wrong. Please try again.";
  }
  // Our own API errors are already written for people.
  return errorText(cause);
}

export function LoginForm() {
  const router = useRouter();
  const user = useUser();
  const [isNew, setIsNew] = useState(useSearchParams().has("new"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    if (user) router.replace("/inbox");
  }, [user, router]);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await work();
    } catch (cause) {
      console.error(cause);
      setError(authError(cause));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const { auth } = ownerClient();
    run(() =>
      isNew
        ? createUserWithEmailAndPassword(auth, email, password)
        : signInWithEmailAndPassword(auth, email, password),
    );
  }

  function reset() {
    if (!email) return setError("Enter your email first, then choose “Forgot password”.");
    run(async () => {
      await sendPasswordResetEmail(ownerClient().auth, email);
      setInfo("If that email has an account, a reset link is on its way.");
    });
  }

  return (
    <div className="w-full max-w-sm space-y-6 rounded-2xl border border-line bg-white p-8">
      <Link href="/">
        <Logo />
      </Link>
      <form onSubmit={submit} className="space-y-4">
        <h1 className="text-xl font-bold">{isNew ? "Create your account" : "Sign in"}</h1>
        <Field label="Email">
          <input
            type="email"
            required
            autoComplete="email"
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <PasswordInput
            required
            minLength={6}
            autoComplete={isNew ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        {info && <p className="text-sm text-neutral-600">{info}</p>}
        <Button type="submit" disabled={busy} className="w-full">
          {isNew ? "Create account" : "Sign in"}
        </Button>
      </form>
      <div className="flex justify-between text-sm">
        <button type="button" className="font-semibold hover:text-brand" onClick={() => setIsNew(!isNew)}>
          {isNew ? "I have an account" : "Create an account"}
        </button>
        {!isNew && (
          <button type="button" className="text-neutral-600 hover:text-brand" onClick={reset}>
            Forgot password
          </button>
        )}
      </div>
    </div>
  );
}
