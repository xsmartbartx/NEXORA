"use client";

import { useState, useTransition } from "react";
import { Button } from "@nexora/ui";
import { generateGrowthContentDraft } from "../actions";

/** Submits by hand instead of through `action`, which would empty the brief when the AI fails. */
export function AiDraftForm({
  className,
  children,
}: Readonly<{ className: string; children: React.ReactNode }>) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        startTransition(async () => {
          const problem = await generateGrowthContentDraft(new FormData(form));
          setError(problem);
          if (!problem) form.reset();
        });
      }}
    >
      {children}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Writing the draft…" : "Generate draft"}
        </Button>
      </div>
    </form>
  );
}
