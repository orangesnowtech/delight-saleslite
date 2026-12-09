import "server-only";
import type { Channel } from "@/lib/types";

/**
 * Pushes a reply out to the customer's channel, after it has been saved.
 * Web chat listens to Firestore directly, so saving the message IS delivery.
 * The WhatsApp Cloud API send goes here when that channel is added.
 */
export async function deliver(channel: Channel, cid: string, text: string): Promise<void> {
  if (channel === "web") return;
  throw new Error(`Channel "${channel}" is not connected (${cid}, ${text.length} chars)`);
}
