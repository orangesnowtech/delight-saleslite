"use client";

import { useState } from "react";
import type { BankAccount } from "@/lib/types";

/** The business's bank details, exactly as the owner saved them, with a copy button. */
export function PaymentCard({ accounts }: { accounts: BankAccount[] }) {
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(number: string) {
    try {
      await navigator.clipboard.writeText(number);
      setCopied(number);
      setTimeout(() => setCopied((current) => (current === number ? null : current)), 2000);
    } catch {
      // Clipboard blocked; the number is on screen to copy by hand.
    }
  }

  return (
    <div className="w-full max-w-xs space-y-2 rounded-xl border border-line bg-white p-3 text-ink">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Pay into</p>
      {accounts.map((account) => (
        <div key={account.accountNumber} className="space-y-0.5 border-t border-line pt-2 first:border-0 first:pt-0">
          <p className="text-sm font-semibold">{account.bank}</p>
          <p className="text-sm">{account.accountName}</p>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-lg tracking-wider">{account.accountNumber}</span>
            <button
              type="button"
              onClick={() => copy(account.accountNumber)}
              className="rounded-full border border-line px-3 py-1 text-xs font-semibold hover:bg-panel"
            >
              {copied === account.accountNumber ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ))}
      <p className="text-xs text-neutral-500">After paying, send a screenshot of your receipt here.</p>
    </div>
  );
}
