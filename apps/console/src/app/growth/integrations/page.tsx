import type { Metadata } from "next";
import { listIntegrationDefinitions } from "@nexora/integrations";
import { listGrowthIntegrations, requestGrowthIntegrationSetup } from "./actions";

export const metadata: Metadata = {
  title: "Integration Hub",
};

const statusLabels: Record<string, string> = {
  disconnected: "Not connected",
  pending: "Setup requested",
  connected: "Connected",
  error: "Needs attention",
  revoked: "Access revoked",
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default async function GrowthIntegrationsPage() {
  const [definitions, connections] = await Promise.all([
    Promise.resolve(listIntegrationDefinitions()),
    listGrowthIntegrations(),
  ]);
  const byProvider = new Map(connections.map((connection) => [connection.provider, connection]));

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <header>
        <p className="text-sm font-medium text-link">NEXORA · Growth Engine</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Integration Hub</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Central inventory of supported providers and organisation setup requests. Provider
          credentials, OAuth exchange, webhook processing and external actions are not enabled in
          this stage.
        </p>
      </header>

      <section className="mt-8 grid gap-3 sm:grid-cols-3">
        {[
          ["Available providers", String(definitions.length)],
          [
            "Setup requests",
            String(connections.filter((item) => item.status === "pending").length),
          ],
          [
            "Connected providers",
            String(connections.filter((item) => item.status === "connected").length),
          ],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-5">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight">{value}</p>
          </div>
        ))}
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Provider catalog</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Request an integration setup for the active organisation.
            </p>
          </div>
          <span className="rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground">
            Metadata only · no external calls
          </span>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {definitions.map((definition) => {
            const connection = byProvider.get(definition.provider);
            const status = connection?.status ?? "disconnected";
            const alreadyRequested = status === "pending" || status === "connected";

            return (
              <article
                key={definition.provider}
                className="rounded-xl border border-border bg-card p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{definition.displayName}</h3>
                    <p className="mt-1 text-xs capitalize text-muted-foreground">
                      {definition.category.replaceAll("_", " ")} · {definition.authMethod}
                    </p>
                  </div>
                  <span className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
                    {statusLabels[status] ?? status}
                  </span>
                </div>

                <div className="mt-4">
                  <p className="text-xs font-medium text-muted-foreground">Capabilities</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {definition.capabilities.map((capability) => (
                      <span
                        key={capability}
                        className="rounded-md bg-muted px-2 py-1 text-[11px] text-muted-foreground"
                      >
                        {capability.replaceAll("_", " ")}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">
                    {connection?.lastVerifiedAt
                      ? `Last verified ${formatDate(connection.lastVerifiedAt)}`
                      : connection?.updatedAt
                        ? `Updated ${formatDate(connection.updatedAt)}`
                        : "No setup activity"}
                  </p>
                  <form action={requestGrowthIntegrationSetup}>
                    <input type="hidden" name="provider" value={definition.provider} />
                    <button
                      type="submit"
                      disabled={alreadyRequested}
                      className="rounded-lg border border-border px-3 py-2 text-xs font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {status === "connected"
                        ? "Connected"
                        : status === "pending"
                          ? "Request pending"
                          : "Request setup"}
                    </button>
                  </form>
                </div>
                {connection?.lastErrorCode ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Last status code: {connection.lastErrorCode}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>

      <section className="mt-8 rounded-xl border border-border bg-muted/30 p-5">
        <h2 className="font-semibold">Security boundary</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
          <li>Only the current organisation’s integration metadata is queried.</li>
          <li>Credential references and secret values are never selected for this UI.</li>
          <li>Setup requests do not start OAuth, validate credentials or call provider APIs.</li>
          <li>
            Webhook ingestion and workflow execution remain disabled until their runtime controls
            ship.
          </li>
        </ul>
      </section>
    </main>
  );
}
