import Link from "next/link";
import { Logo } from "@/components/ui";

const BENEFITS = [
  ["Never miss a message", "Answers every customer in seconds. 2am, Sunday, public holiday."],
  ["Answers and qualifies", "Handles “how much?” and “is it available?”, and spots your real buyers."],
  ["Captures every lead", "Customers' names and numbers become a contact list you own."],
  ["Speaks their language", "English, Pidgin, Yoruba, Hausa and Igbo, automatically."],
  ["Understands voice notes", "Your customers send voice notes. It listens and replies."],
  ["You stay in control", "Watch live, whisper an answer to your AI, or take over the chat."],
];

const STEPS = [
  ["Tell it about your business", "Fill in a simple template: products, prices, common questions."],
  ["Turn it on", "Share your chat link or add it to your website, and switch the assistant on."],
  ["Watch it work", "It answers and sells. You see every conversation in one place."],
];

export default function Home() {
  return (
    <div className="mx-auto max-w-5xl px-6">
      <header className="flex items-center justify-between py-6">
        <Logo />
        <Link href="/login" className="text-sm font-semibold hover:text-brand">
          Sign in
        </Link>
      </header>

      <main>
        <section className="border-b-4 border-brand py-16 sm:py-24">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">DXI Marketing</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
            Your AI sales rep. It never leaves a “how much?” unanswered.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-neutral-600">
            Answers every customer the moment they message, sorts serious buyers from browsers,
            captures their contact and helps close the sale. Live in a day.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/login?new"
              className="rounded-lg bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark"
            >
              Get set up
            </Link>
            <a
              href="https://wa.me/2348074533441"
              className="rounded-lg border border-line px-6 py-3 font-semibold hover:bg-panel"
            >
              Talk to us on WhatsApp
            </a>
          </div>
        </section>

        <section className="grid gap-x-10 gap-y-8 py-16 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map(([title, body]) => (
            <div key={title}>
              <h2 className="font-bold">{title}</h2>
              <p className="mt-1 text-sm text-neutral-600">{body}</p>
            </div>
          ))}
        </section>

        <section className="rounded-2xl bg-ink p-8 text-white sm:p-12">
          <h2 className="text-2xl font-bold">Live in a day</h2>
          <ol className="mt-6 grid gap-8 sm:grid-cols-3">
            {STEPS.map(([title, body], index) => (
              <li key={title}>
                <span className="text-3xl font-bold text-brand">{index + 1}</span>
                <h3 className="mt-2 font-bold">{title}</h3>
                <p className="mt-1 text-sm text-neutral-300">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="py-16">
          <h2 className="text-2xl font-bold">From ₦250,000 to get started</h2>
          <p className="mt-2 max-w-2xl text-neutral-600">
            A one-time setup, then a small monthly that keeps your AI running. Your exact plan is
            confirmed when you sign up. No long contract.
          </p>
        </section>
      </main>

      <footer className="border-t border-line py-8 text-sm text-neutral-600">
        WhatsApp / Call 0807 453 3441 · hello@dximarketing.com · dximarketing.com
      </footer>
    </div>
  );
}
