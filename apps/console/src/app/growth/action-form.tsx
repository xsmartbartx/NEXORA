"use client";

import { useState, useTransition } from "react";

function contents(form: HTMLFormElement): string {
  return JSON.stringify([...new FormData(form)]);
}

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
    <form
      // Saves when the form is sent before this script has loaded. After that `onSubmit` takes
      // over, because React empties a form after its `action`, also when it was refused.
      action={action as unknown as (formData: FormData) => Promise<void>}
      onSubmit={(event) => {
        event.preventDefault();
        if (saving) return;
        const form = event.currentTarget;
        const formData = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
        const sent = contents(form);
        startSaving(async () => {
          const found = await action(formData);
          setProblem(found);
          // Something typed while saving is the start of the next entry.
          if (!found && clearAfterSave && contents(form) === sent) form.reset();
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
