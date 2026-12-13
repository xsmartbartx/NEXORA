import Link from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";

type ChromeLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  children: ReactNode;
};

/**
 * A same-site path ("/pricing") becomes a Next `<Link>` for client-side
 * navigation; anything else (another host, an anchor) is a plain `<a>`. Both
 * open in the same tab: the chrome never uses target="_blank".
 */
export function ChromeLink({ href, children, ...rest }: ChromeLinkProps) {
  if (href.startsWith("/") && !href.startsWith("//")) {
    return (
      <Link href={href} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}
