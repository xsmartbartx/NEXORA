"use client";

import { useEffect } from "react";
import Link from "next/link";
import { captureClientError } from "@nexora/observability";
import { Button, buttonVariants } from "@nexora/ui";

function Message({
  title,
  text,
  children,
}: Readonly<{ title: string; text: string; children: React.ReactNode }>) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 text-sm text-muted-foreground">{text}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>
    </div>
  );
}

const homeLink = (
  <Link href="/" className={buttonVariants({ variant: "secondary" })}>
    Go to the start page
  </Link>
);

/** An app's `error.tsx`: what a person sees when a page or an action on it fails. */
export function ErrorPage({ error, retry }: Readonly<{ error: unknown; retry: () => void }>) {
  // Set only on errors from the server, which `onRequestError` has already reported.
  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;

  useEffect(() => {
    if (!digest) captureClientError(error);
  }, [digest, error]);

  return (
    <Message
      title="Something went wrong"
      text="The page could not be loaded or your change could not be saved. Try again. If it keeps happening, contact hello@onenexora.com."
    >
      <Button onClick={() => retry()}>Try again</Button>
      {homeLink}
      {digest ? (
        <p className="mt-4 w-full text-xs text-muted-foreground">
          Error code for support: {digest}
        </p>
      ) : null}
    </Message>
  );
}

/** An app's `not-found.tsx`. */
export function NotFoundPage() {
  return (
    <Message
      title="This page doesn’t exist"
      text="The address may be mistyped, or the page has moved."
    >
      {homeLink}
    </Message>
  );
}
