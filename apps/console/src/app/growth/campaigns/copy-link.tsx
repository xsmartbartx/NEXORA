"use client";

import { useState } from "react";
import { Button } from "@nexora/ui";

/** A link shown in full, with a button that copies it. */
export function CopyLink({ channel, link }: Readonly<{ channel: string; link: string }>) {
  const [copied, setCopied] = useState(false);

  return (
    <li className="flex items-center gap-3 py-2">
      <span className="w-24 shrink-0 text-sm font-medium">{channel}</span>
      <code className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={link}>
        {link}
      </code>
      <Button
        size="sm"
        variant="secondary"
        aria-label={`Copy ${channel} link`}
        onClick={async () => {
          await navigator.clipboard.writeText(link);
          setCopied(true);
        }}
        onBlur={() => setCopied(false)}
      >
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </Button>
    </li>
  );
}
