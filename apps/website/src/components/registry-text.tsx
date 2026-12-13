import { Fragment } from "react";

/**
 * Registry prose is Markdown-lite: the only markup in use is `inline code`.
 * Render that as <code> and everything else as plain text (never as HTML).
 */
export function RegistryText({ text }: { text: string }) {
  return (
    <>
      {text
        .split("`")
        .map((part, index) =>
          index % 2 === 1 ? (
            <code key={index}>{part}</code>
          ) : (
            <Fragment key={index}>{part}</Fragment>
          ),
        )}
    </>
  );
}
