"use client";

import { signOut } from "firebase/auth";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button, ErrorNote, Field, inputClass, Logo, Notice } from "@/components/ui";
import { errorText, ownerClient } from "@/lib/client/firebase";
import { OwnerProvider, ownerApi, useBusiness, useUser } from "@/lib/client/owner";
import { can, CAN, ROLE_LABEL } from "@/lib/types";
import { Welcome } from "./welcome";

/** Pages with a permission are hidden from people whose role doesn't have it. */
const NAV: [href: string, label: string, need?: keyof typeof CAN][] = [
  ["/inbox", "Inbox"],
  ["/products", "Products"],
  ["/steer", "Steer", "steer"],
  ["/contacts", "Contacts"],
  ["/setup", "Setup", "setup"],
  ["/team", "Team", "setup"],
  ["/install", "Install"],
];

export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useUser();
  const { bid, business, role, isNew, error } = useBusiness(user);

  useEffect(() => {
    if (user === null) router.replace("/login");
  }, [user, router]);

  if (error) return <Notice>{error}</Notice>;
  if (user && isNew) return <Welcome fallback={<CreateBusiness />} />;
  if (!user || !bid || !business) return <Notice>Loading…</Notice>;

  const nav = NAV.filter(([, , need]) => !need || can(role, need));
  const blocked = NAV.find(([href, , need]) => pathname.startsWith(href) && need && !can(role, need));

  return (
    <OwnerProvider value={{ bid, business, email: user.email, uid: user.uid, role }}>
      <div className="flex h-dvh flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-3">
          <Link href="/inbox">
            <Logo />
          </Link>
          <nav className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
            {nav.map(([href, label]) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                  pathname === href ? "bg-ink text-white" : "text-neutral-600 hover:bg-panel"
                }`}
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <Link href={can(role, "setup") ? "/setup" : "/inbox"} className="flex items-center gap-2">
              <span
                className={`size-2 rounded-full ${business.assistantOn ? "bg-green-600" : "bg-neutral-400"}`}
              />
              AI {business.assistantOn ? "on" : "off"}
            </Link>
            {role !== "owner" && (
              <span className="rounded bg-panel px-2 py-0.5 text-xs font-semibold text-neutral-600">
                {ROLE_LABEL[role]}
              </span>
            )}
            <button
              type="button"
              className="text-neutral-500 hover:text-brand"
              onClick={() => signOut(ownerClient().auth)}
            >
              Sign out
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {blocked ? <Notice>Your role can&apos;t open this page. Ask the business owner if you need it.</Notice> : children}
        </div>
      </div>
    </OwnerProvider>
  );
}

function CreateBusiness() {
  const [name, setName] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      // The layout is listening for the new business and moves on by itself.
      await ownerApi("POST", "/api/businesses", { name, accessCode });
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-panel p-6">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-white p-8"
      >
        <Logo />
        <h1 className="text-xl font-bold">What&apos;s your business called?</h1>
        <Field label="Business name">
          <input
            required
            maxLength={120}
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <p className="text-sm text-neutral-600">
          Joining someone else&apos;s team? Open the invite link they sent you instead.
        </p>
        <Field label="Access code" hint="From DXI Marketing, when you signed up.">
          <input
            className={inputClass}
            value={accessCode}
            onChange={(e) => setAccessCode(e.target.value)}
          />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" disabled={busy} className="w-full">
          Continue
        </Button>
        <button
          type="button"
          className="text-sm text-neutral-500 hover:text-brand"
          onClick={() => signOut(ownerClient().auth)}
        >
          Sign out
        </button>
      </form>
    </main>
  );
}
