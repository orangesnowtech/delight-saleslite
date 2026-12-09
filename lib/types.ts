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

/** A product as customers see it on the chat's menu. */
export type MenuItem = ProductCard & { category: string; details: string };

/* -------------------------------------------------------------- Orders */

export const MAX_ORDER_LINES = 30;
export const MAX_ORDER_QTY = 99;

/** What the chat sends: only ids and quantities. Names and prices come from the product list. */
export const basketSchema = z
  .array(
    z.object({
      productId: z.string().min(1).max(64),
      qty: z.number().int().min(1).max(MAX_ORDER_QTY),
    }),
  )
  .min(1, "Your basket is empty")
  .max(MAX_ORDER_LINES, `A basket can hold up to ${MAX_ORDER_LINES} different items`);

/** The AI setting how many of a product are in the customer's basket. */
export type BasketChange = ProductCard & { qty: number };

export type OrderLine = { productId: string; name: string; price: number | null; qty: number };
/** A basket the customer sent, priced by the server. */
export type Order = {
  lines: OrderLine[];
  /** Sum of priced lines, in naira. */
  total: number;
  /** Lines with no price ("price on request"), left out of the total. */
  unpriced: number;
  /** Older orders have no status: they were placed. */
  status?: "placed" | "cancelled";
};
/** What a customer's order message did. */
export type OrderChange = "placed" | "added" | "cancelled";

/** Add or update many products at once (catalogue import). With an id, it updates that one. */
export const productBatchSchema = z.object({
  items: z
    .array(productSchema.extend({ id: z.string().max(64).optional() }))
    .min(1)
    .max(MAX_PRODUCTS),
});

/** Where customers pay. Shown to them as a card, never typed out by the AI. */
export const bankAccountSchema = z.object({
  bank: text(60).min(1, "Add the bank's name"),
  accountName: text(100).min(1, "Add the account name"),
  accountNumber: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "Nigerian account numbers have 10 digits"),
});
export type BankAccount = z.infer<typeof bankAccountSchema>;

export const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno",
  "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT (Abuja)", "Gombe",
  "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos",
  "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
  "Taraba", "Yobe", "Zamfara",
] as const;

export const MAX_LOCATIONS = 50;

/** A shop, branch or pickup point customers can visit or call. */
export const locationSchema = z.object({
  id: z.string().min(1).max(64),
  name: text(80),
  state: z.enum(NIGERIAN_STATES, "Choose the state"),
  address: text(300).min(1, "Every location needs an address"),
  phones: z.array(text(30).min(1)).max(3),
  email: z.union([z.literal(""), z.email("That email address doesn't look right").max(120)]),
});
export type Location = z.infer<typeof locationSchema>;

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
  bankAccounts: z.array(bankAccountSchema).max(3, "Add up to 3 accounts").default([]),
  locations: z.array(locationSchema).max(MAX_LOCATIONS).default([]),
});

export type Faq = z.infer<typeof faqSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Business = Settings & { ownerUid: string };

/** Businesses created before a field existed don't store it; fill in the defaults. */
export const withDefaults = <T extends object>(business: T) =>
  ({ bankAccounts: [], locations: [], ...business }) as T & Pick<Settings, "bankAccounts" | "locations">;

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
  reason: "question" | "handoff" | "payment" | "error" | "off" | "limit";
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
  /** The latest basket the customer sent. */
  order?: Order & { at: T };
  /** Who last cleared a "check payment" flag, so the owner can see it was done. */
  paymentChecked?: { by: Sender; detail: string; at: T };
  createdAt: T;
};

export type Author = "customer" | "ai" | "owner";
export type Message<T = unknown> = {
  author: Author;
  text: string;
  voice: boolean;
  /** Product cards the AI attached to its reply. */
  products?: ProductCard[];
  /** Bank details card the AI attached when the customer was ready to pay. */
  payment?: BankAccount[];
  /** A file the customer sent, e.g. proof of payment. Fetched through the API, never public. */
  attachment?: Attachment;
  /** What the AI read on a receipt. What the customer claims, not proof of payment. */
  receipt?: ReceiptReading | null;
  /** The customer's order after this message: placed, added to, or cancelled. */
  order?: Order;
  orderChange?: OrderChange;
  /** Quantities the AI set in the customer's basket (0 removes). Applied by their chat. */
  basket?: BasketChange[];
  /** Team member who sent an owner-side message. */
  by?: Sender;
  createdAt: T;
};
export type Whisper<T = unknown> = { text: string; used: boolean; by?: Sender; createdAt: T };
export type Sender = { uid: string; name: string };
export type Directive<T = unknown> = { text: string; by?: Sender; createdAt: T };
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

export type Attachment = { kind: "image" | "pdf"; name: string; path: string };

export const receiptReadingSchema = z.object({
  isReceipt: z
    .boolean()
    .describe("True only if this is a bank transfer receipt, payment confirmation or deposit slip"),
  amount: z.number().nullable().describe("Amount paid in naira as a plain number"),
  sender: z.string().nullable().describe("Name of the person or account that sent the money"),
  recipient: z.string().nullable().describe("Account name the money was sent to"),
  recipientAccount: z.string().nullable().describe("Account number or bank the money was sent to"),
  date: z.string().nullable().describe("Date and time of the payment as shown"),
  reference: z.string().nullable().describe("Transaction reference or session ID"),
  status: z.string().nullable().describe("Status shown, e.g. Successful, Pending, Failed"),
});
export type ReceiptReading = z.infer<typeof receiptReadingSchema>;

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

/** A store location read from an uploaded file. */
export const extractedLocationSchema = z.object({
  name: z.string().describe("Branch or store name, e.g. 'Ikeja branch', or empty"),
  state: z.enum(NIGERIAN_STATES).nullable().describe("Nigerian state the address is in"),
  address: z.string().describe("Full street address as written"),
  phones: z.array(z.string()).describe("Phone numbers for this location, as written"),
  email: z.string().describe("Email for this location, or empty"),
});
export type ExtractedLocation = z.infer<typeof extractedLocationSchema>;
export const locationListSchema = z.object({ locations: z.array(extractedLocationSchema) });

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
  locations: z.array(extractedLocationSchema).describe("Shops, branches or pickup points with an address"),
  instructions: z
    .array(z.string())
    .describe(
      "Standing rules for how the assistant should behave, each one short, clear and self-contained, written as an instruction to the assistant",
    ),
});
export type Questionnaire = z.infer<typeof questionnaireSchema>;

export const catalogueSchema = z.object({ products: z.array(extractedProductSchema) });

/* ---------------------------------------------------------------- Team */

export const ROLES = ["owner", "supervisor", "staff"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  supervisor: "Supervisor",
  staff: "Staff",
};

/**
 * What each role may do. The server checks these on every request; the dashboard only uses
 * them to hide what someone can't use.
 */
export const CAN = {
  /** Business details, bank accounts, locations, questionnaire, team. */
  setup: ["owner"],
  /** Standing instructions, including "remember this" on a whisper. */
  steer: ["owner", "supervisor"],
  /** Add, edit (prices too), delete, photos, menu upload. Everyone can mark in/out of stock. */
  editProducts: ["owner", "supervisor"],
} as const satisfies Record<string, readonly Role[]>;
export const can = (role: Role, what: keyof typeof CAN) =>
  (CAN[what] as readonly Role[]).includes(role);

export const MAX_TEAM = 20;
export const INVITE_DAYS = 7;

/** owners/{uid}: which business a signed-in person works for. No role means the owner. */
export type Membership = { businessId: string; role?: Role; name?: string };

/** businesses/{bid}/team/{id}: an invite until accepted, then a member. */
export type TeamMember<T = unknown> = {
  name: string;
  email: string;
  role: Exclude<Role, "owner">;
  status: "invited" | "active";
  /** sha256 of the invite secret; removed once accepted. */
  tokenHash?: string;
  expiresAt?: T;
  uid?: string;
  createdAt: T;
  joinedAt?: T;
};

export const inviteSchema = z.object({
  name: text(60).min(1, "Add their name"),
  email: z.string().trim().toLowerCase().email("That email address doesn't look right"),
  role: z.enum(["supervisor", "staff"]),
});
