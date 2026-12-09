import { z } from "zod";
import { db } from "@/lib/server/firebase";
import { HttpError, readJson, requireUser, respond } from "@/lib/server/http";
import { defaultGreeting, settingsSchema, type Business } from "@/lib/types";

const createSchema = z.object({
  name: settingsSchema.shape.name,
  accessCode: z.string().max(100).default(""),
});

export function POST(request: Request) {
  return respond(async () => {
    const user = await requireUser(request);
    if (user.firebase.sign_in_provider === "anonymous") {
      throw new HttpError(403, "Please create an account first");
    }
    const { name, accessCode } = await readJson(request, createSchema);

    const expected = process.env.SIGNUP_ACCESS_CODE;
    if (!expected && process.env.NODE_ENV === "production") {
      throw new HttpError(503, "Sign-ups are closed right now");
    }
    if (expected && accessCode.trim() !== expected) {
      throw new HttpError(403, "That access code isn't right");
    }

    const business: Business = {
      ownerUid: user.uid,
      name,
      assistantName: "",
      about: "",
      location: "",
      hours: "",
      delivery: "",
      payment: "",
      greeting: defaultGreeting(name),
      tone: "friendly",
      // Off until the owner has filled in the template.
      assistantOn: false,
      bankAccounts: [],
      locations: [],
      faqs: [],
    };
    const ownerRef = db().collection("owners").doc(user.uid);
    const businessRef = db().collection("businesses").doc();
    await db().runTransaction(async (tx) => {
      if ((await tx.get(ownerRef)).exists) throw new HttpError(409, "You already have a business");
      tx.create(businessRef, business);
      tx.create(ownerRef, { businessId: businessRef.id });
    });
    return { businessId: businessRef.id };
  });
}
