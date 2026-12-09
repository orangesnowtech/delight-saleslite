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
  await ref.create({
    ...input,
    status: "invited",
    ...fields,
    createdAt: FieldValue.serverTimestamp(),
  } satisfies TeamMember<unknown>);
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
    if (member.uid) {
      const membershipRef = refs.membership(member.uid);
      const membership = (await tx.get(membershipRef)).data() as Membership | undefined;
      if (membership?.businessId === bid) tx.delete(membershipRef);
    }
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
  const membershipRef = refs.membership(user.uid);
  await db().runTransaction(async (tx) => {
    const [current, membership] = await Promise.all([tx.get(found.ref), tx.get(membershipRef)]);
    const member = current.data() as TeamMember | undefined;
    // Checked again inside the transaction, so a link can't be used twice at the same moment.
    if (member?.status !== "invited" || member.tokenHash !== found.member.tokenHash) {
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
      uid: user.uid,
      joinedAt: FieldValue.serverTimestamp(),
      tokenHash: FieldValue.delete(),
      expiresAt: FieldValue.delete(),
    });
  });
  return { businessId: found.bid };
}
