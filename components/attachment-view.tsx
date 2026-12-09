"use client";

import type { Auth } from "firebase/auth";
import { useEffect, useState } from "react";
import type { Attachment } from "@/lib/types";

/**
 * A private file (e.g. a receipt). It has no public link, so it is fetched with the
 * viewer's sign-in and shown from a local blob URL.
 */
export function AttachmentView({
  auth,
  url,
  attachment,
  light,
}: {
  auth: Auth;
  url: string;
  attachment: Pick<Attachment, "kind" | "name">;
  light?: boolean;
}) {
  const [blob, setBlob] = useState<{ url: string; failed: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        const response = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} });
        if (!response.ok) throw new Error(String(response.status));
        objectUrl = URL.createObjectURL(await response.blob());
        if (!cancelled) setBlob({ url: objectUrl, failed: false });
      } catch {
        if (!cancelled) setBlob({ url: "", failed: true });
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [auth, url]);

  const linkClass = `text-xs font-semibold underline ${light ? "text-white" : "text-ink"}`;
  if (!blob) return <span className="block text-xs opacity-80">Loading {attachment.kind === "pdf" ? "PDF" : "photo"}…</span>;
  if (blob.failed) return <span className="block text-xs opacity-80">Couldn&apos;t load {attachment.name}</span>;
  if (attachment.kind === "pdf") {
    return (
      <a href={blob.url} target="_blank" rel="noreferrer" className={linkClass}>
        📄 {attachment.name}
      </a>
    );
  }
  return (
    <a href={blob.url} target="_blank" rel="noreferrer" className="block">
      {/* A local blob: the image optimiser can't fetch it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={blob.url} alt={attachment.name} className="max-h-64 w-auto rounded-lg" />
    </a>
  );
}
