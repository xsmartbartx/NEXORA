import { chromeConfig } from "@/lib/chrome-config";

/**
 * The console's footer: the copyright and links to status, docs and developers. The theme switch
 * is in the shell's header, at the top of every page (ADR-0020).
 */
export function ConsoleFooter() {
  const links = [
    { label: "Status", href: chromeConfig.statusUrl },
    { label: "Docs", href: chromeConfig.docsUrl },
    { label: "Developers", href: chromeConfig.developersUrl },
  ];
  return (
    <footer className="border-t border-border px-6 py-4 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <p>
          &copy; {new Date().getFullYear()} {chromeConfig.brand}
        </p>
        <nav aria-label="Platform" className="flex flex-wrap gap-x-4 gap-y-2">
          {links.map((link) => (
            <a key={link.label} href={link.href} className="hover:text-foreground">
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
