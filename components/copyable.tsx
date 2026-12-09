"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

/** A value with a Copy button, e.g. a link to send someone. */
export function Copyable({ text }: { text: string }) {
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
