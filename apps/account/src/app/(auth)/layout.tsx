import { GlobalBar, GlobalFooter, LocalNav } from "@nexora/chrome";
import { isClerkConfigured } from "@nexora/auth/config";
import { SetupRequiredNotice } from "@nexora/shell";
import { chromeConfig } from "@/lib/chrome-config";

/**
 * Sign-in and sign-up sit inside the NEXORA bar and footer, as one more page of onenexora.com
 * rather than a separate site. The footer's theme switch starts from System, as the root layout's
 * head script does on Account (ADR-0020).
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <GlobalBar
        config={chromeConfig}
        themeFallback="system"
        localNav={<LocalNav label="Account" name="Account" href="/" sections={[]} />}
      />
      <main id="main" className="flex flex-1 flex-col">
        {/*
         * sign-in/sign-up render Clerk's <SignIn />/<SignUp /> directly and
         * have no `requireAuth()` guard of their own (they're the pre-auth
         * entry point) — so unlike every other protected route, nothing
         * else stops them from rendering a Clerk component with no
         * ClerkProvider ancestor when Clerk isn't configured. Gate here
         * instead, once, for the whole route group.
         */}
        {isClerkConfigured() ? children : <SetupRequiredNotice appName="Account" />}
      </main>
      <GlobalFooter config={chromeConfig} themeFallback="system" />
    </div>
  );
}
