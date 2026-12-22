"use client";

import { useState, useTransition } from "react";

/**
 * A form that says what to put right and keeps what was typed when `action`
 * returns a problem. With `clearAfterSave` it is empty again once saved.
 */
export function ActionForm({
  action,
  clearAfterSave = false,
  className,
  children,
}: Readonly<{
  action: (formData: FormData) => Promise<string | null>;
  clearAfterSave?: boolean;
  className?: string;
  children: React.ReactNode;
}>) {
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  return (
    // Submitted by hand: React empties a form after its own `action`, also when it failed.
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (saving) return;
        const form = event.currentTarget;
        const formData = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
        startSaving(async () => {
          const found = await action(formData);
          setProblem(found);
          if (!found && clearAfterSave) form.reset();
        });
      }}
      aria-busy={saving}
    >
      <div className={className}>{children}</div>
      {problem ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
