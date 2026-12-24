import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { Page, PageHeader } from "@nexora/ui";
import { ApiKeyManager } from "./api-key-manager";
import { listApiKeys } from "./actions";

export const metadata: Metadata = {
  title: "API Keys",
};

export default async function ApiKeysPage() {
  const { orgRole } = await requireOrg();

  let keys;
  let dbError: string | null = null;
  try {
    keys = await listApiKeys();
  } catch {
    // DATABASE_URL is a placeholder until a real Postgres instance is wired
    // up (see the root README) — fail this one page gracefully, not the app.
    dbError = "Keys can’t be loaded right now. Try again in a minute.";
  }

  return (
    <Page>
      <PageHeader
        title="API Keys"
        description={
          <>
            Keys let your scripts and servers use NEXORA as your organisation. Each key is shown in
            full once, when you create it.
          </>
        }
      />

      <div className="mt-8">
        {dbError ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            {dbError}
          </div>
        ) : (
          <ApiKeyManager initialKeys={keys ?? []} canManage={orgRole === "org:admin"} />
        )}
      </div>
    </Page>
  );
}
