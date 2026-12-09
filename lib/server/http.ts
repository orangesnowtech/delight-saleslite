import "server-only";
import { z } from "zod";
import type { DecodedIdToken } from "firebase-admin/auth";
import type { Business } from "@/lib/types";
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

/** Same 404 for "missing" and "not yours", so ids can't be probed. */
export async function requireOwner(request: Request, bid: string): Promise<Business> {
  const user = await requireUser(request);
  const business = (await refs.business(safeId(bid)).get()).data() as Business | undefined;
  if (!business || business.ownerUid !== user.uid) throw new HttpError(404, "Not found");
  return business;
}
