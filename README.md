# Sales Engine Lite

AI sales rep for DXI Marketing's customers. Next.js, Firebase (Auth + Firestore), Gemini.

## Run locally

Needs Node 20.9+, Java 21 and the Firebase CLI.

1. Copy `.env.example` to `.env.local`. For the emulators, uncomment the last block, set
   `NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-sales-engine` and `NEXT_PUBLIC_FIREBASE_API_KEY=demo-key`.
2. Add a `GEMINI_API_KEY`.
3. `npm run emulators` in one terminal, `npm run dev` in another.

## Use a real Firebase project

1. Enable **Email/Password** and **Anonymous** sign-in (anonymous is for chat visitors).
2. Create a Firestore database, then `firebase deploy --only firestore --project <id>`.
3. Fill in `.env.local`, remove the emulator lines, and set `SIGNUP_ACCESS_CODE`.

## How it fits together

- `lib/server/engine.ts`: the conversation engine. Every channel calls `receiveMessage`.
- `lib/server/ai.ts`: the Gemini prompt and schemas.
- `lib/server/channels.ts`: outbound delivery. WhatsApp plugs in here.
- `app/(dashboard)`: owner pages. `app/chat/[bid]`: customer web chat. `public/widget.js`: embed.
- Browsers only read Firestore (`firestore.rules`); every write goes through `app/api`.
- Whispers are in their own collection so a customer's chat listener can never receive them.
