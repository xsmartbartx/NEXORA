import type { AnchorHTMLAttributes } from "react";

/** `next/link` outside Next: a plain anchor (the chrome's links all leave the page anyway). */
export default function Link({
  href,
  prefetch: _prefetch,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) {
  return <a href={href} {...props} />;
}
