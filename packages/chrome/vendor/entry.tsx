/**
 * The NEXORA chrome for sites outside this monorepo (ADR-0018 "vendored chrome"): the same
 * GlobalBar, LocalNav and GlobalFooter as onenexora.com, compiled with React into one script that
 * defines two custom elements, rendered in the light DOM so nexora-chrome.css styles them:
 *
 *   <nexora-bar product="Vigilo" product-href="/" open-label="Open Vigilo"
 *     open-href="/dashboard" sections='[{"label":"Pricing","href":"/pricing"}]'></nexora-bar>
 *   <main id="main">...</main>
 *   <nexora-footer></nexora-footer>
 *
 * Every attribute is optional; without `product` the bar has no local nav. `theme-fallback`
 * (light, the default; dark or system) is what no saved theme choice means, matching the page's
 * head script. The nav model and every host are built in from the registry and the production
 * URLs; rebuild (npm run vendor -w @nexora/chrome) when they change.
 */
import { createRoot, type Root } from "react-dom/client";
import { createChromeConfig } from "../src/config";
import { GlobalBar } from "../src/global-bar";
import { GlobalFooter } from "../src/global-footer";
import { LocalNav } from "../src/local-nav";
import { parseFallback, parseLinks } from "./attributes";

const config = createChromeConfig();

abstract class ChromeElement extends HTMLElement {
  private root: Root | null = null;

  protected abstract content(): React.ReactNode;

  connectedCallback() {
    if (this.root) return;
    // The page around the element may be React too. Without a prefix both make the same useId ids
    // (_r_0_, _r_1_, ...), and a label in the page then points into the bar.
    this.root = createRoot(this, { identifierPrefix: `${this.localName}-` });
    this.root.render(this.content());
  }

  disconnectedCallback() {
    this.root?.unmount();
    this.root = null;
  }
}

class NexoraBar extends ChromeElement {
  protected content() {
    const product = this.getAttribute("product");
    const openLabel = this.getAttribute("open-label");
    const openHref = this.getAttribute("open-href");
    const localNav = product ? (
      <LocalNav
        name={product}
        label={product}
        href={this.getAttribute("product-href") ?? "/"}
        sections={parseLinks(this.getAttribute("sections"))}
        open={openLabel && openHref ? { label: openLabel, href: openHref } : undefined}
      />
    ) : undefined;
    return (
      <GlobalBar
        config={config}
        localNav={localNav}
        themeFallback={parseFallback(this.getAttribute("theme-fallback"))}
      />
    );
  }
}

class NexoraFooter extends ChromeElement {
  protected content() {
    return (
      <GlobalFooter
        config={config}
        themeFallback={parseFallback(this.getAttribute("theme-fallback"))}
      />
    );
  }
}

if (typeof customElements !== "undefined") {
  if (!customElements.get("nexora-bar")) customElements.define("nexora-bar", NexoraBar);
  if (!customElements.get("nexora-footer")) customElements.define("nexora-footer", NexoraFooter);
}
