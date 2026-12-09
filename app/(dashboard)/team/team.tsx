"use client";

import type { Timestamp } from "firebase/firestore";
import { useState, type FormEvent } from "react";
import { Copyable } from "@/components/copyable";
import { Button, ErrorNote, Field, inputClass, Notice, PageHeader } from "@/components/ui";
import { errorText } from "@/lib/client/firebase";
import { timeLabel, useLiveList, type WithId } from "@/lib/client/live";
import { ownerApi, useOwner } from "@/lib/client/owner";
import { INVITE_DAYS, MAX_TEAM, ROLE_LABEL, type TeamMember } from "@/lib/types";

type Stored = WithId<TeamMember<Timestamp>>;
type InviteRole = TeamMember["role"];
/** The link to send, shown under the person it was made for. */
type Link = { id: string; name: string; url: string };

const linkFor = (token: string) => `${window.location.origin}/join?t=${token}`;

const WHAT_THEY_CAN = [
  ["Reply to customers, take over from the AI, whisper", true, true],
  ["Mark a payment as checked", true, true],
  ["Mark products in or out of stock", true, true],
  ["Change prices, add products and photos", true, false],
  ["Steer the AI", true, false],
  ["Setup, bank accounts, store locations, team", false, false],
] as const;

export function Team() {
  const { bid, email } = useOwner();
  const team = useLiveList<TeamMember<Timestamp>>(`businesses/${bid}/team`, "createdAt", MAX_TEAM);
  const [link, setLink] = useState<Link | null>(null);
  const [error, setError] = useState("");

  if (team.error) return <Notice>{team.error}</Notice>;
  if (!team.data) return <Notice>Loading…</Notice>;
  const members = team.data;

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <PageHeader title="Team">
        Add the people who answer customers with you. Each person gets their own login, and you can
        remove them at any time.
      </PageHeader>

      <InviteForm
        bid={bid}
        full={members.length >= MAX_TEAM}
        onInvited={(next) => {
          setError("");
          setLink(next);
        }}
      />

      <section className="space-y-3">
        <h2 className="text-lg font-bold">People</h2>
        <ErrorNote>{error}</ErrorNote>
        <ul className="divide-y divide-line rounded-xl border border-line bg-white">
          <li className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">You</p>
              <p className="truncate text-sm text-neutral-500">{email}</p>
            </div>
            <span className="text-sm font-semibold">Owner</span>
          </li>
          {members.map((member) => (
            <MemberRow
              key={member.id}
              bid={bid}
              member={member}
              link={link?.id === member.id ? link.url : null}
              onLink={(url) => setLink({ id: member.id, name: member.name, url })}
              onError={setError}
            />
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">What each role can do</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              <th className="py-2 font-semibold"></th>
              <th className="w-28 py-2 text-center font-semibold">Supervisor</th>
              <th className="w-28 py-2 text-center font-semibold">Staff</th>
            </tr>
          </thead>
          <tbody>
            {WHAT_THEY_CAN.map(([what, supervisor, staff]) => (
              <tr key={what} className="border-b border-line">
                <td className="py-2">{what}</td>
                <td className="py-2 text-center">{supervisor ? "✓" : "–"}</td>
                <td className="py-2 text-center">{staff ? "✓" : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-neutral-500">
          Only you can change bank accounts, so nobody else can redirect your customers&apos;
          payments.
        </p>
      </section>
    </main>
  );
}

function InviteForm({
  bid,
  full,
  onInvited,
}: {
  bid: string;
  full: boolean;
  onInvited: (link: Link) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("staff");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await ownerApi<{ token: string }>("POST", `/api/businesses/${bid}/team`, {
        name,
        email,
        role,
      });
      // The invite's id is the middle part of the token.
      onInvited({ id: token.split(".")[1], name: name.trim(), url: linkFor(token) });
      setName("");
      setEmail("");
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-line bg-white p-4">
      <h2 className="font-bold">Invite someone</h2>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_10rem]">
        <Field label="Name">
          <input
            required
            maxLength={60}
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            required
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Role">
          <select
            className={inputClass}
            value={role}
            onChange={(e) => setRole(e.target.value as InviteRole)}
          >
            <option value="staff">Staff</option>
            <option value="supervisor">Supervisor</option>
          </select>
        </Field>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" disabled={busy || full}>
        {busy ? "Creating link…" : "Create invite link"}
      </Button>
      {full && <p className="text-sm text-neutral-600">Your team is full ({MAX_TEAM} people).</p>}
    </form>
  );
}

function MemberRow({
  bid,
  member,
  link,
  onLink,
  onError,
}: {
  bid: string;
  member: Stored;
  link: string | null;
  onLink: (url: string) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const url = `/api/businesses/${bid}/team/${member.id}`;
  const invited = member.status === "invited";
  // When the page opened is close enough for a 7-day expiry.
  const [openedAt] = useState(Date.now);
  const expired = invited && member.expiresAt && member.expiresAt.toMillis() < openedAt;

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    onError("");
    try {
      await work();
    } catch (cause) {
      onError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    const question = invited
      ? `Cancel the invite for ${member.name}?`
      : `Remove ${member.name}? They'll lose access straight away.`;
    if (confirm(question)) run(() => ownerApi("DELETE", url));
  }

  const message = link
    ? `Hi ${member.name}, here's your link to join our customer inbox. It works once and expires in ${INVITE_DAYS} days: ${link}`
    : "";

  return (
    <li className="space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{member.name}</p>
          <p className="truncate text-sm text-neutral-500">
            {member.email}
            {invited &&
              (expired
                ? " · invite expired"
                : member.expiresAt
                  ? ` · invited, link expires ${timeLabel(member.expiresAt)}`
                  : " · invited")}
          </p>
        </div>
        <select
          aria-label={`Role for ${member.name}`}
          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
          value={member.role}
          disabled={busy}
          onChange={(e) => run(() => ownerApi("PATCH", url, { role: e.target.value }))}
        >
          <option value="staff">{ROLE_LABEL.staff}</option>
          <option value="supervisor">{ROLE_LABEL.supervisor}</option>
        </select>
        {invited && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const { token } = await ownerApi<{ token: string }>("PATCH", url, { renew: true });
                onLink(linkFor(token));
              })
            }
          >
            New link
          </Button>
        )}
        <Button variant="ghost" disabled={busy} onClick={remove}>
          {invited ? "Cancel invite" : "Remove"}
        </Button>
      </div>
      {link && (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3">
          <p className="text-sm text-amber-900">
            Send this link to {member.name}. They&apos;ll confirm {member.email} is theirs before
            joining. It works once and expires in {INVITE_DAYS} days. It&apos;s only shown now; if
            you lose it, press New link.
          </p>
          <Copyable text={link} />
          <a
            className="inline-block text-sm font-semibold text-brand underline"
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noreferrer"
          >
            Send on WhatsApp
          </a>
        </div>
      )}
    </li>
  );
}
