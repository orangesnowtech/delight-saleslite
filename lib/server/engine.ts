import "server-only";
import {
  FieldValue,
  type DocumentData,
  type Transaction,
  type UpdateData,
} from "firebase-admin/firestore";
import {
  withDefaults,
  type Attachment,
  type Attention,
  type BasketChange,
  type Author,
  type Business,
  type Channel,
  type Contact,
  type Conversation,
  type Directive,
  type Lead,
  type Message,
  type Order,
  type OrderChange,
  type ProductCard,
  type ReceiptReading,
  type Sender,
  type Whisper,
} from "@/lib/types";
import { generateReply, type AiReply } from "./ai";
import { deliver } from "./channels";
import { db, refs } from "./firebase";
import { HttpError } from "./http";
import { consumeAiCall } from "./limits";
import { customerGavePhone, normalisePhone } from "./phone";
import { listProducts } from "./products";

/** Customers often send several short messages in a row; wait and answer them together. */
const DEBOUNCE_MS = 1500;
const HISTORY = 40;

const now = () => FieldValue.serverTimestamp();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const EMPTY_LEAD: Lead = {
  name: null,
  phone: null,
  stage: "browsing",
  interest: null,
  language: null,
  summary: null,
};

const lastMessage = (author: Author, text: string) => ({
  lastText: text.slice(0, 140),
  lastAuthor: author,
  lastMessageAt: now(),
});

/**
 * Entry point for every channel: store the customer's message, then let the AI answer.
 * messageId makes retries and webhook redeliveries safe.
 */
export async function receiveMessage(input: {
  bid: string;
  cid: string;
  channel: Channel;
  messageId: string;
  text: string;
  voice: boolean;
  attachment?: Attachment;
  receipt?: ReceiptReading | null;
  order?: Order;
  orderChange?: OrderChange;
}): Promise<void> {
  const { bid, cid, channel, messageId, text, voice, attachment, receipt, order, orderChange } = input;
  // A receipt needs a human: the AI can't see the bank account, and receipts can be faked.
  const paymentCheck: Attention | null = attachment ? paymentAttention(receipt ?? null) : null;
  const conversationRef = refs.conversation(bid, cid);
  const messageRef = refs.messages(bid, cid).doc(messageId);

  const turnSeq = await db().runTransaction(async (tx) => {
    const [conversationDoc, messageDoc] = await tx.getAll(conversationRef, messageRef);
    if (messageDoc.exists) return null;
    const conversation = conversationDoc.data() as Conversation | undefined;
    const seq = (conversation?.turnSeq ?? 0) + 1;

    tx.create(messageRef, {
      author: "customer",
      text,
      voice,
      ...(attachment ? { attachment, receipt: receipt ?? null } : {}),
      ...(order ? { order, orderChange: orderChange ?? "placed" } : {}),
      createdAt: now(),
    });
    if (conversation) {
      tx.update(conversationRef, {
        ...lastMessage("customer", text),
        turnSeq: seq,
        unread: FieldValue.increment(1),
        // Sending a basket is as clear a buying signal as there is.
        ...(order && orderChange !== "cancelled"
          ? { order: { ...order, at: now() }, "lead.stage": "ready_to_buy" }
          : {}),
        ...(orderChange === "cancelled"
          ? { order: { ...order, at: now() }, attention: cancelAttention(conversation, order) }
          : {}),
        // A file that isn't a readable receipt mustn't hide a real payment still to check.
        ...(paymentCheck && (receipt?.isReceipt || conversation.attention?.reason !== "payment")
          ? { attention: paymentCheck }
          : {}),
      });
    } else {
      tx.create(conversationRef, {
        channel,
        mode: "ai",
        lead: order ? { ...EMPTY_LEAD, stage: "ready_to_buy" } : EMPTY_LEAD,
        ...(order ? { order: { ...order, at: now() } } : {}),
        attention: paymentCheck,
        turnSeq: seq,
        aiThinkingAt: null,
        unread: 1,
        createdAt: now(),
        ...lastMessage("customer", text),
      });
    }
    return seq;
  });

  if (turnSeq !== null) await runTurn(bid, cid, turnSeq, DEBOUNCE_MS);
}

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

/** Tells the owner an order was cancelled, and to sort out a refund if money may have been sent. */
function cancelAttention(conversation: Conversation, order: Order | undefined): Attention {
  const mayHavePaid = conversation.attention?.reason === "payment" || Boolean(conversation.paymentChecked);
  const total = order ? ` (${naira(order.total)}${order.unpriced ? " plus items on request" : ""})` : "";
  return mayHavePaid
    ? {
        reason: "payment",
        detail: `The customer cancelled their order${total} after sending a receipt. Check whether they paid and arrange a refund.`,
      }
    : { reason: "handoff", detail: `The customer cancelled their order${total}.` };
}

/** The owner's to-do for a file the customer sent, built from what the receipt claims. */
function paymentAttention(receipt: ReceiptReading | null): Attention {
  if (!receipt) {
    return { reason: "payment", detail: "The customer sent a file we couldn't read. Open it to check." };
  }
  if (!receipt.isReceipt) {
    return { reason: "payment", detail: "The customer sent a file that doesn't look like a receipt. Open it to check." };
  }
  const parts = [
    receipt.amount !== null && naira(receipt.amount),
    receipt.sender && `from ${receipt.sender}`,
    (receipt.recipient || receipt.recipientAccount) &&
      `to ${[receipt.recipient, receipt.recipientAccount].filter(Boolean).join(" ")}`,
    receipt.date && `on ${receipt.date}`,
    receipt.status && `(${receipt.status})`,
  ].filter(Boolean);
  return {
    reason: "payment",
    detail: `Payment proof received${parts.length ? `: says ${parts.join(" ")}` : ""}. Check your bank app before releasing the order.`.slice(0, 300),
  };
}

/**
 * One AI reply. It is written only if, at commit time, nothing newer has arrived and the owner
 * hasn't taken over, so a takeover mid-generation always wins.
 */
async function runTurn(bid: string, cid: string, turnSeq: number, delay = 0): Promise<void> {
  if (delay) await sleep(delay);
  const conversationRef = refs.conversation(bid, cid);
  const isCurrent = (c: Conversation) => c.turnSeq === turnSeq && c.mode === "ai";

  const flag = (attention: Attention) =>
    db().runTransaction(async (tx) => {
      const conversation = (await tx.get(conversationRef)).data() as Conversation;
      if (!isCurrent(conversation)) return;
      // Keep a waiting payment check: it already sends the owner to this chat.
      const keep = conversation.attention?.reason === "payment";
      tx.update(conversationRef, { attention: keep ? conversation.attention : attention, aiThinkingAt: null });
    });

  try {
    const conversation = (await conversationRef.get()).data() as Conversation;
    if (!isCurrent(conversation)) return;

    const business = withDefaults((await refs.business(bid).get()).data() as Business);
    if (!business.assistantOn) {
      await flag({ reason: "off", detail: "Your assistant is switched off, so nobody has replied." });
      return;
    }
    if (!(await consumeAiCall(bid))) {
      await flag({ reason: "limit", detail: "Today's AI limit is used up. Take over to reply." });
      return;
    }

    await conversationRef.update({ aiThinkingAt: now() });
    const [messageDocs, whisperDocs, directiveDocs, products] = await Promise.all([
      refs.messages(bid, cid).orderBy("createdAt").limitToLast(HISTORY).get(),
      refs.whispers(bid, cid).orderBy("createdAt").limitToLast(20).get(),
      refs.directives(bid).orderBy("createdAt").limitToLast(50).get(),
      listProducts(bid),
    ]);
    const messages = messageDocs.docs.map((d) => d.data() as Message);
    const whispers = whisperDocs.docs.map((d) => ({ ref: d.ref, ...(d.data() as Whisper) }));
    const pending = whispers.filter((w) => !w.used);

    const result = await generateReply({
      business,
      products,
      directives: directiveDocs.docs.map((d) => d.data() as Directive),
      lead: conversation.lead,
      messages,
      usedWhispers: whispers.filter((w) => w.used),
      newWhispers: pending,
    });

    // Only real products, each once; the model only ever sees ids we gave it.
    const cards: ProductCard[] = [...new Set(result.showProducts)]
      .map((id) => products.find((p) => p.id === id))
      .filter((p) => p !== undefined)
      .slice(0, 3)
      .map(({ id, name, price, imageUrl }) => ({ id, name, price, imageUrl }));

    // Basket quantities the AI set: real, in-stock products only, each once.
    const basket: BasketChange[] = [];
    for (const { productId, qty } of result.setBasket) {
      const product = products.find((p) => p.id === productId);
      if (!product || basket.some((b) => b.id === productId)) continue;
      if (qty > 0 && !product.available) continue;
      const { id, name, price, imageUrl } = product;
      basket.push({ id, name, price, imageUrl, qty: Math.max(0, Math.min(99, Math.round(qty))) });
      if (basket.length === 10) break;
    }

    const payment = result.showPaymentDetails && business.bankAccounts.length ? business.bankAccounts : null;

    const customerTexts = messages.filter((m) => m.author === "customer").map((m) => m.text);
    const sent = await db().runTransaction(async (tx) => {
      const latest = (await tx.get(conversationRef)).data() as Conversation;
      if (!isCurrent(latest)) return false;

      const lead = mergeLead(latest.lead, result, customerTexts);
      const contactRef = lead.phone ? refs.contacts(bid).doc(lead.phone.slice(1)) : null;
      const contact = contactRef
        ? ((await tx.get(contactRef)).data() as Contact | undefined)
        : undefined;

      // The customer asked the AI, in words, to cancel the order they sent.
      const open = latest.order && latest.order.status !== "cancelled" ? latest.order : null;
      const cancelled: Order | null =
        result.cancelOrder && open
          ? { lines: open.lines, total: open.total, unpriced: open.unpriced, status: "cancelled" }
          : null;

      tx.create(refs.messages(bid, cid).doc(), {
        author: "ai",
        ...(cancelled ? { order: cancelled, orderChange: "cancelled" } : {}),
        text: result.reply,
        voice: false,
        ...(cards.length ? { products: cards } : {}),
        ...(payment ? { payment } : {}),
        ...(basket.length ? { basket } : {}),
        createdAt: now(),
      });
      for (const whisper of pending) tx.update(whisper.ref, { used: true });
      tx.update(conversationRef, {
        ...lastMessage("ai", result.reply),
        lead,
        attention: cancelled
          ? cancelAttention(latest, cancelled)
          : nextAttention(latest.attention, result, pending.length > 0),
        ...(cancelled ? { order: { ...cancelled, at: now() } } : {}),
        aiThinkingAt: null,
      });
      if (contactRef) {
        tx.set(contactRef, {
          phone: lead.phone,
          // Anyone can type anyone's number, so never overwrite a name we already hold.
          name: contact?.name ?? lead.name,
          stage: lead.stage,
          interest: lead.interest ?? contact?.interest ?? null,
          language: lead.language,
          channel: latest.channel,
          firstSeenAt: contact?.firstSeenAt ?? now(),
          lastSeenAt: now(),
        });
      }
      return true;
    });

    if (sent) await deliver(conversation.channel, cid, result.reply);
  } catch (error) {
    console.error("AI turn failed", { bid, cid }, error);
    await flag({ reason: "error", detail: "The AI could not reply. Take over to answer." });
  }
}

function mergeLead(lead: Lead, result: AiReply, customerTexts: string[]): Lead {
  const phone = result.customerPhone ? normalisePhone(result.customerPhone) : null;
  return {
    name: result.customerName?.slice(0, 80) ?? lead.name,
    phone: phone && customerGavePhone(phone, customerTexts) ? phone : lead.phone,
    stage: result.stage,
    interest: result.interest?.slice(0, 160) ?? lead.interest,
    language: result.language.slice(0, 40),
    summary: result.summary.slice(0, 300),
  };
}

function nextAttention(
  current: Attention | null,
  result: AiReply,
  answeredByWhisper: boolean,
): Attention | null {
  // A payment to check outranks anything else until the owner deals with it.
  if (current?.reason === "payment") return current;
  if (result.ownerNeeded !== "no") {
    return {
      reason: result.ownerNeeded,
      detail: (result.ownerQuestion ?? result.summary).slice(0, 300),
    };
  }
  // An open question stays open until the owner deals with it, even if the chat moves on.
  const stillOpen = current?.reason === "question" || current?.reason === "handoff";
  return stillOpen && !answeredByWhisper ? current : null;
}

// --- Owner actions ---------------------------------------------------------

async function updateConversation(
  bid: string,
  cid: string,
  change: (conversation: Conversation, tx: Transaction) => UpdateData<DocumentData>,
): Promise<Conversation> {
  const ref = refs.conversation(bid, cid);
  return db().runTransaction(async (tx) => {
    const conversation = (await tx.get(ref)).data() as Conversation | undefined;
    if (!conversation) throw new HttpError(404, "Conversation not found");
    tx.update(ref, change(conversation, tx));
    return conversation;
  });
}

export async function whisper(
  bid: string,
  cid: string,
  business: Business,
  text: string,
  remember: boolean,
  by: Sender,
): Promise<void> {
  if (!business.assistantOn) {
    throw new HttpError(409, "Your assistant is switched off. Switch it on in Setup to whisper.");
  }
  const before = await updateConversation(bid, cid, (conversation, tx) => {
    if (conversation.mode !== "ai") {
      throw new HttpError(409, "You've taken over this chat. Hand it back to whisper to the AI.");
    }
    tx.create(refs.whispers(bid, cid).doc(), { text, used: false, by, createdAt: now() });
    if (remember) tx.create(refs.directives(bid).doc(), { text, by, createdAt: now() });
    return { turnSeq: conversation.turnSeq + 1 };
  });
  await runTurn(bid, cid, before.turnSeq + 1);
}

export async function takeOver(bid: string, cid: string): Promise<void> {
  await updateConversation(bid, cid, () => ({
    mode: "human",
    attention: null,
    aiThinkingAt: null,
    unread: 0,
  }));
}

export async function handBack(bid: string, cid: string): Promise<void> {
  const before = await updateConversation(bid, cid, (conversation) => {
    if (conversation.mode !== "human") throw new HttpError(409, "The AI already has this chat.");
    return { mode: "ai", turnSeq: conversation.turnSeq + 1 };
  });
  // Pick up straight away if the customer is still waiting for an answer.
  if (before.lastAuthor === "customer") await runTurn(bid, cid, before.turnSeq + 1);
}

export async function sendAsOwner(bid: string, cid: string, text: string, by: Sender): Promise<void> {
  const conversation = await updateConversation(bid, cid, (current, tx) => {
    if (current.mode !== "human") throw new HttpError(409, "Take over the chat before replying.");
    tx.create(refs.messages(bid, cid).doc(), {
      author: "owner",
      text,
      voice: false,
      by,
      createdAt: now(),
    });
    return lastMessage("owner", text);
  });
  await deliver(conversation.channel, cid, text);
}

export async function dismissAttention(bid: string, cid: string, by: Sender): Promise<void> {
  await updateConversation(bid, cid, (conversation) => ({
    attention: null,
    // Keep a record of who signed off a payment, so the owner can follow it up.
    ...(conversation.attention?.reason === "payment"
      ? { paymentChecked: { by, detail: conversation.attention.detail, at: now() } }
      : {}),
  }));
}

export async function markRead(bid: string, cid: string): Promise<void> {
  await updateConversation(bid, cid, () => ({ unread: 0 }));
}
