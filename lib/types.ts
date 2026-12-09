import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

export const MAX_PRODUCTS = 500;

/** The greeting a new business starts with. */
export const defaultGreeting = (name: string) => `Hi! Welcome to ${name}. How can I help you today?`;

/** What the owner edits on a product. Stored at businesses/{bid}/products/{pid}. */
export const productSchema = z.object({
  name: text(120).min(1, "Every product needs a name"),
  /** Menu section or product group, e.g. "Pastries". Empty if none. */
  category: text(60),
  /** Naira. null means "price on request". */
  price: z.number().nonnegative().max(1e12).nullable(),
  details: text(500),
  available: z.boolean(),
});
export type ProductInput = z.infer<typeof productSchema>;

/** A stored product. The photo is set only through the image upload route. */
export type Product<T = unknown> = ProductInput & {
  imageUrl: string | null;
  imagePath: string | null;
  createdAt: T;
  updatedAt: T;
};

/** A product as shown inside a chat message; a snapshot, so later edits don't rewrite history. */
export type ProductCard = {
  id: string;
  name: string;
  price: number | null;
  imageUrl: string | null;
};

/** Add or update many products at once (catalogue import). With an id, it updates that one. */
export const productBatchSchema = z.object({
  items: z
    .array(productSchema.extend({ id: z.string().max(64).optional() }))
    .min(1)
    .max(MAX_PRODUCTS),
});

export const faqSchema = z.object({
  id: z.string().min(1).max(64),
  question: text(300).min(1, "Every FAQ needs a question"),
  answer: text(1000).min(1, "Every FAQ needs an answer"),
});

/** The setup template the owner fills in. */
export const settingsSchema = z.object({
  name: text(120).min(1, "Your business needs a name"),
  assistantName: text(60),
  about: text(1500),
  location: text(400),
  hours: text(300),
  delivery: text(600),
  payment: text(600),
  greeting: text(300),
  tone: z.enum(["friendly", "professional", "playful"]),
  assistantOn: z.boolean(),
  faqs: z.array(faqSchema).max(60),
});

export type Faq = z.infer<typeof faqSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Business = Settings & { ownerUid: string };

export const conversationActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("whisper"),
    text: text(1000).min(1),
    remember: z.boolean().default(false),
  }),
  z.object({ action: z.literal("send"), text: text(2000).min(1) }),
  z.object({ action: z.literal("takeover") }),
  z.object({ action: z.literal("handback") }),
  z.object({ action: z.literal("dismiss") }),
  z.object({ action: z.literal("read") }),
]);
export type ConversationAction = z.input<typeof conversationActionSchema>;

export type Channel = "web" | "whatsapp";
export type Stage = "browsing" | "interested" | "ready_to_buy";
export const STAGE_LABEL: Record<Stage, string> = {
  browsing: "Browsing",
  interested: "Interested",
  ready_to_buy: "Ready to buy",
};

export type Attention = {
  reason: "question" | "handoff" | "error" | "off" | "limit";
  detail: string;
};

export type Lead = {
  name: string | null;
  phone: string | null;
  stage: Stage;
  interest: string | null;
  language: string | null;
  summary: string | null;
};

/** T is the timestamp type, which differs between the web and admin SDKs. */
export type Conversation<T = unknown> = {
  channel: Channel;
  mode: "ai" | "human";
  lead: Lead;
  attention: Attention | null;
  /** Bumped whenever something new needs a reply; a turn only commits if it is still current. */
  turnSeq: number;
  aiThinkingAt: T | null;
  lastText: string;
  lastAuthor: Author;
  lastMessageAt: T;
  unread: number;
  createdAt: T;
};

export type Author = "customer" | "ai" | "owner";
export type Message<T = unknown> = {
  author: Author;
  text: string;
  voice: boolean;
  /** Product cards the AI attached to its reply. */
  products?: ProductCard[];
  createdAt: T;
};
export type Whisper<T = unknown> = { text: string; used: boolean; createdAt: T };
export type Directive<T = unknown> = { text: string; createdAt: T };
export type Contact<T = unknown> = {
  phone: string;
  name: string | null;
  stage: Stage;
  interest: string | null;
  language: string | null;
  channel: Channel;
  firstSeenAt: T;
  lastSeenAt: T;
};

export type PublicBusiness = Pick<Business, "name" | "assistantName" | "greeting">;

/** A product read from a menu, price list, brochure or questionnaire. */
export const extractedProductSchema = z.object({
  name: z.string(),
  category: z.string().describe("Menu section or product group as the document names it, or empty"),
  price: z.number().nullable().describe("In naira as a plain number; null if not stated"),
  details: z.string().describe("Description, sizes, portions, variants, colours, condition, warranty"),
  available: z.boolean().describe("False only if the document says it is out of stock or unavailable"),
});
export type ExtractedProduct = z.infer<typeof extractedProductSchema>;

/** What the AI could read from an uploaded business questionnaire. Empty means "not found". */
export const questionnaireSchema = z.object({
  name: z.string().describe("Business name"),
  about: z.string().describe("What they sell and to whom"),
  location: z.string().describe("Address or area, and how to find them"),
  hours: z.string().describe("Opening days and times"),
  delivery: z.string().describe("Delivery areas, fees and timelines"),
  payment: z.string().describe("Accepted payment methods and when payment is due"),
  assistantName: z.string().describe("Name for the AI assistant, only if the form gives one"),
  greeting: z.string().describe("Welcome message for customers, only if the form gives one"),
  tone: z.enum(["friendly", "professional", "playful"]).nullable().describe("Only if the form says"),
  products: z.array(extractedProductSchema),
  faqs: z.array(z.object({ question: z.string(), answer: z.string() })),
  instructions: z
    .array(z.string())
    .describe(
      "Standing rules for how the assistant should behave, each one short, clear and self-contained, written as an instruction to the assistant",
    ),
});
export type Questionnaire = z.infer<typeof questionnaireSchema>;

export const catalogueSchema = z.object({ products: z.array(extractedProductSchema) });
