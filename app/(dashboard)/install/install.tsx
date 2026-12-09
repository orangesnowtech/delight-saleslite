"use client";

import { PageHeader } from "@/components/ui";
import { useOwner } from "@/lib/client/owner";
import { Copyable } from "@/components/copyable";

export function Install() {
  const { bid } = useOwner();
  // Safe to read here: the dashboard only renders children in the browser, once signed in.
  const origin = window.location.origin;
  const link = `${origin}/chat/${bid}`;

  return (
    <main className="mx-auto max-w-2xl space-y-8 p-6">
      <PageHeader title="Put your AI where customers are">
        Share the link, or add the chat bubble to your website.
      </PageHeader>
      <section className="space-y-3">
        <h2 className="font-bold">Your chat link</h2>
        <p className="text-sm text-neutral-600">For your Instagram bio, status, ads or flyers.</p>
        <Copyable text={link} />
        <a href={link} target="_blank" className="inline-block text-sm font-semibold text-brand">
          Open it and test your AI →
        </a>
      </section>
      <section className="space-y-3">
        <h2 className="font-bold">Your website</h2>
        <p className="text-sm text-neutral-600">
          Paste this just before <code>&lt;/body&gt;</code> on every page.
        </p>
        <Copyable text={`<script src="${origin}/widget.js" data-business="${bid}" async></script>`} />
      </section>
      <section className="space-y-1 rounded-xl border border-line p-4">
        <h2 className="font-bold">WhatsApp</h2>
        <p className="text-sm text-neutral-600">Coming next.</p>
      </section>
    </main>
  );
}

