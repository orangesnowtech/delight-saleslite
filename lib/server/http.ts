import "server-only";
import { z } from "zod";
import type { DecodedIdToken } from "firebase-admin/auth";
import { can, CAN, type Business, type Membership, type Role, type Sender } from "@/lib/types";
import { adminAuth, refs } from "./firebase";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Turns thrown errors into JSON responses without leaking internals. */
export async function respond(work: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json((await work()) ?? { ok: true });
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof z.ZodError) {
      return Response.json(
        { error: error.issues[0]?.message ?? "Invalid request" },
        { status: 400 },
      );
    }
    console.error(error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

/** Firestore ids come from the URL; reject anything that could change the path. */
export function safeId(id: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new HttpError(404, "Not found");
  return id;
}

export async function readJson<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "Invalid request");
  }
  return schema.parse(body);
}

export async function requireUser(request: Request): Promise<DecodedIdToken> {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new HttpError(401, "Please sign in");
  try {
    return await adminAuth().verifyIdToken(token);
  } catch {
    throw new HttpError(401, "Your session has expired. Please sign in again.");
  }
}

export type Member = { business: Business; role: Role; sender: Sender };

const ONLY: Record<keyof typeof CAN, string> = {
  setup: "Only the business owner can change this.",
  steer: "Only the owner or a supervisor can change the AI's instructions.",
  editProducts: "Only the owner or a supervisor can change products.",
};

/**
 * The signed-in person's place in this business: the owner, or a team member the owner added.
 * Same 404 for "missing" and "not yours", so ids can't be probed. Removing someone from the team
 * deletes their membership, so access stops on their very next request.
 */
export async function requireMember(
  request: Request,
  bid: string,
  need?: keyof typeof CAN,
): Promise<Member> {
  const user = await requireUser(request);
  const id = safeId(bid);
  const [businessSnap, membershipSnap] = await Promise.all([
    refs.business(id).get(),
    refs.membership(user.uid).get(),
  ]);
  const business = businessSnap.data() as Business | undefined;
  const membership = membershipSnap.data() as Membership | undefined;
  if (!business) throw new HttpError(404, "Not found");

  let role: Role;
  if (business.ownerUid === user.uid) role = "owner";
  else if (membership?.businessId === id && membership.role && membership.role !== "owner") {
    role = membership.role;
  } else throw new HttpError(404, "Not found");

  if (need && !can(role, need)) throw new HttpError(403, ONLY[need]);
  return {
    business,
    role,
    sender: { uid: user.uid, name: membership?.name || (role === "owner" ? "Owner" : "Team") },
  };
}
