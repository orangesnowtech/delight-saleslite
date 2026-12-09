import "server-only";
import { db, refs } from "./firebase";

const MESSAGES_PER_MINUTE = 12;

/** Per-customer flood guard. */
export async function admitMessage(bid: string, cid: string): Promise<boolean> {
  const ref = db().collection("rateLimits").doc(`${bid}_${cid}`);
  return db().runTransaction(async (tx) => {
    const now = Date.now();
    const current = (await tx.get(ref)).data() as { start: number; count: number } | undefined;
    const fresh = !current || now - current.start > 60_000;
    const count = fresh ? 1 : current.count + 1;
    if (count > MESSAGES_PER_MINUTE) return false;
    tx.set(ref, { start: fresh ? now : current.start, count });
    return true;
  });
}

/** Per-business daily cap. This is what bounds the Gemini bill if a chat link is abused. */
export async function consumeAiCall(bid: string): Promise<boolean> {
  const limit = Number(process.env.DAILY_AI_LIMIT) || 1000;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
  const ref = refs.usage(bid).doc(day);
  return db().runTransaction(async (tx) => {
    const used = ((await tx.get(ref)).data()?.aiCalls as number | undefined) ?? 0;
    if (used >= limit) return false;
    tx.set(ref, { aiCalls: used + 1 });
    return true;
  });
}
