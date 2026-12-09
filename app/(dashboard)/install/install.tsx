"use client";

import { useState } from "react";
import { Button, PageHeader } from "@/components/ui";
import { useOwner } from "@/lib/client/owner";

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

function Copyable({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 select-all break-all rounded-lg bg-panel px-3 py-2 text-xs">
        {text}
      </code>
      <Button
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
