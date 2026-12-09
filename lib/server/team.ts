import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import {
  INVITE_DAYS,
  MAX_TEAM,
  ROLE_LABEL,
  type Business,
  type Membership,
  type TeamMember,
} from "@/lib/types";
import { db, refs } from "./firebase";
import { HttpError, safeId } from "./http";

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");

/**
 * An invite link carries "bid.inviteId.secret". Only a hash of the secret is stored, so even
 * someone who can read the database can't rebuild a working link.
 */
function newSecret() {
  const secret = randomBytes(24).toString("base64url");
  return {
    secret,
    fields: {
      tokenHash: hash(secret),
      expiresAt: Timestamp.fromMillis(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    },
  };
}
const tokenFor = (bid: string, id: string, secret: string) => `${bid}.${id}.${secret}`;

/**
 * pendingInvites/{hash of email} -> the invite waiting for that email, so someone who signs in
 * normally (instead of reopening their invite link) still joins. Server only. The latest invite
 * for an email wins.
 */
type Pointer = { businessId: string; inviteId: string };
const pointerFor = (email: string) =>
  db().collection("pendingInvites").doc(hash(email.trim().toLowerCase()));

export async function invite(
  bid: string,
  input: Pick<TeamMember, "name" | "email" | "role">,
): Promise<{ token: string }> {
  const team = await refs.team(bid).get();
  if (team.size >= MAX_TEAM) throw new HttpError(409, `A team can have up to ${MAX_TEAM} people.`);
  if (team.docs.some((d) => (d.data() as TeamMember).email === input.email)) {
    throw new HttpError(409, "That email is already on your team.");
  }
  const { secret, fields } = newSecret();
  const ref = refs.team(bid).doc();
  const batch = db().batch();
  batch.create(ref, {
    ...input,
    status: "invited",
    ...fields,
    createdAt: FieldValue.serverTimestamp(),
  } satisfies TeamMember<unknown>);
  batch.set(pointerFor(input.email), { businessId: bid, inviteId: ref.id } satisfies Pointer);
  await batch.commit();
  return { token: tokenFor(bid, ref.id, secret) };
}

/** A fresh link for a pending invite; the old one stops working. */
export async function renewInvite(bid: string, id: string): Promise<{ token: string }> {
  const ref = refs.team(bid).doc(safeId(id));
  const { secret, fields } = newSecret();
  await db().runTransaction(async (tx) => {
    const member = (await tx.get(ref)).data() as TeamMember | undefined;
    if (member?.status !== "invited") throw new HttpError(404, "That invite no longer exists.");
    tx.update(ref, fields);
  });
  return { token: tokenFor(bid, id, secret) };
}

export async function changeRole(bid: string, id: string, role: TeamMember["role"]) {
  const ref = refs.team(bid).doc(safeId(id));
  await db().runTransaction(async (tx) => {
    const member = (await tx.get(ref)).data() as TeamMember | undefined;
    if (!member) throw new HttpError(404, "That person isn't on your team any more.");
    tx.update(ref, { role });
    if (member.uid) tx.update(refs.membership(member.uid), { role });
  });
}

/** Cancels an invite or removes a member. Their access ends on their next request. */
export async function removeMember(bid: string, id: string) {
  const ref = refs.team(bid).doc(safeId(id));
  await db().runTransaction(async (tx) => {
    const member = (await tx.get(ref)).data() as TeamMember | undefined;
    if (!member) return;
    const pointerRef = pointerFor(member.email);
    const pointer = (await tx.get(pointerRef)).data() as Pointer | undefined;
    if (member.uid) {
      const membershipRef = refs.membership(member.uid);
      const membership = (await tx.get(membershipRef)).data() as Membership | undefined;
      if (membership?.businessId === bid) tx.delete(membershipRef);
    }
    if (pointer?.businessId === bid && pointer.inviteId === id) tx.delete(pointerRef);
    tx.delete(ref);
  });
}

type Found = { bid: string; ref: FirebaseFirestore.DocumentReference; member: TeamMember<Timestamp> };

async function findInvite(token: string): Promise<Found> {
  const [bid, id, secret] = token.split(".");
  const gone = new HttpError(404, "This invite link isn't valid. Ask for a new one.");
  if (!bid || !id || !secret) throw gone;
  let ref;
  try {
    ref = refs.team(safeId(bid)).doc(safeId(id));
  } catch {
    throw gone;
  }
  const member = (await ref.get()).data() as TeamMember<Timestamp> | undefined;
  if (member?.status !== "invited" || member.tokenHash !== hash(secret)) throw gone;
  if (!member.expiresAt || member.expiresAt.toMillis() < Date.now()) {
    throw new HttpError(410, "This invite link has expired. Ask for a new one.");
  }
  return { bid, ref, member };
}

/** What the join page shows before someone signs in. */
export async function describeInvite(token: string) {
  const { bid, member } = await findInvite(token);
  const business = (await refs.business(bid).get()).data() as Business | undefined;
  if (!business) throw new HttpError(404, "This invite link isn't valid. Ask for a new one.");
  return {
    business: business.name,
    name: member.name,
    email: member.email,
    role: ROLE_LABEL[member.role],
  };
}

export async function acceptInvite(
  token: string,
  user: { uid: string; email?: string; email_verified?: boolean },
) {
  const found = await findInvite(token);
  if (user.email?.toLowerCase() !== found.member.email) {
    throw new HttpError(403, `This invite is for ${found.member.email}. Sign in with that email.`);
  }
  // Proves they own the inbox the owner invited, so a leaked link alone isn't enough to join.
  if (!user.email_verified) {
    throw new HttpError(403, "Confirm your email first: open the link we emailed you.");
  }
  await join(found, user.uid, (member) => member.tokenHash === found.member.tokenHash);
  return { businessId: found.bid };
}

type User = { uid: string; email?: string; email_verified?: boolean };

/** Makes the invite a membership. `still` re-checks the invite inside the transaction. */
async function join(found: Found, uid: string, still: (member: TeamMember) => boolean) {
  const membershipRef = refs.membership(uid);
  const pointerRef = pointerFor(found.member.email);
  await db().runTransaction(async (tx) => {
    const [current, membership, pointer] = await Promise.all([
      tx.get(found.ref),
      tx.get(membershipRef),
      tx.get(pointerRef),
    ]);
    const member = current.data() as TeamMember | undefined;
    // Checked again inside the transaction, so an invite can't be used twice at the same moment.
    if (member?.status !== "invited" || !still(member)) {
      throw new HttpError(404, "This invite link isn't valid. Ask for a new one.");
    }
    const existing = membership.data() as Membership | undefined;
    if (existing && existing.businessId !== found.bid) {
      throw new HttpError(409, "This account already belongs to another business. Use a different email.");
    }
    if (existing && !existing.role) {
      throw new HttpError(409, "This is the owner's account.");
    }
    tx.set(membershipRef, {
      businessId: found.bid,
      role: member.role,
      name: member.name,
    } satisfies Membership);
    tx.update(found.ref, {
      status: "active",
      uid,
      joinedAt: FieldValue.serverTimestamp(),
      tokenHash: FieldValue.delete(),
      expiresAt: FieldValue.delete(),
    });
    const p = pointer.data() as Pointer | undefined;
    if (p?.businessId === found.bid && p.inviteId === found.ref.id) tx.delete(pointerRef);
  });
}

/**
 * Invites created before the pendingInvites lookup existed have no entry there. Look through
 * the businesses' teams instead (few businesses, so cheap), newest invite first.
 */
async function findOlderInvite(email: string): Promise<Pointer | undefined> {
  const businesses = await db().collection("businesses").select().limit(500).get();
  const found: { pointer: Pointer; at: number }[] = [];
  await Promise.all(
    businesses.docs.map(async (business) => {
      const invites = await refs.team(business.id).where("email", "==", email).get();
      for (const invite of invites.docs) {
        const member = invite.data() as TeamMember<Timestamp>;
        if (member.status !== "invited") continue;
        found.push({
          pointer: { businessId: business.id, inviteId: invite.id },
          at: member.createdAt?.toMillis?.() ?? 0,
        });
      }
    }),
  );
  return found.sort((a, b) => b.at - a.at)[0]?.pointer;
}

export type PendingResult =
  | { status: "none" }
  | { status: "joined" | "unverified" | "expired"; business: string };

/**
 * For someone signed in with no business: joins the team that invited their email, if any.
 * This is what lets a new member simply sign in after confirming their email.
 */
export async function joinPending(user: User): Promise<PendingResult> {
  if (!user.email) return { status: "none" };
  const pointer =
    ((await pointerFor(user.email).get()).data() as Pointer | undefined) ??
    (await findOlderInvite(user.email.toLowerCase()));
  if (!pointer) return { status: "none" };
  const ref = refs.team(pointer.businessId).doc(pointer.inviteId);
  const [memberDoc, businessDoc] = await Promise.all([ref.get(), refs.business(pointer.businessId).get()]);
  const member = memberDoc.data() as TeamMember<Timestamp> | undefined;
  const business = (businessDoc.data() as Business | undefined)?.name;
  if (!business || member?.status !== "invited" || member.email !== user.email.toLowerCase()) {
    return { status: "none" };
  }
  if (!member.expiresAt || member.expiresAt.toMillis() < Date.now()) return { status: "expired", business };
  if (!user.email_verified) return { status: "unverified", business };
  await join({ bid: pointer.businessId, ref, member }, user.uid, () => true);
  return { status: "joined", business };
}
