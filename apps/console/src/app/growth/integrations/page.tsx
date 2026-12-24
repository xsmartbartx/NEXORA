import type { Metadata } from "next";
import { Badge, buttonVariants, Page, PageHeader, Section } from "@nexora/ui";
import { getGrowthIntegrations, retryGrowthEvent, sendTestEvent } from "./actions";

export const metadata: Metadata = {
  title: "Growth integrations",
};

const buttonClass = buttonVariants({ variant: "secondary", size: "sm" });

const EVENT_NAMES: Record<string, string> = {
  "growth.lead.created": "Lead added",
  "growth.lead.updated": "Lead changed",
  "growth.lead.deleted": "Lead deleted",
  "growth.campaign.created": "Campaign created",
  "growth.campaign.updated": "Campaign updated",
  "growth.campaign.status_changed": "Campaign status changed",
  "growth.content.approval_requested": "Content submitted for approval",
  "growth.content.approved": "Content approved",
  "growth.report.created": "Report created",
  "growth.test": "Test event",
};

const STATUS_NAMES: Record<string, string> = {
  queued: "Waiting",
  running: "Sending",
  succeeded: "Delivered",
  failed: "Will retry",
  cancelled: "Not sent, record no longer eligible",
  dead_letter: "Not delivered",
};

function Connection({ name, connected, text }: { name: string; connected: boolean; text: string }) {
  return (
    <section className="rounded-xl border border-border bg-card p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{name}</h2>
        <Badge variant={connected ? "success" : "neutral"}>
          {connected ? "Connected" : "Not connected"}
        </Badge>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
    </section>
  );
}

export default async function GrowthIntegrationsPage() {
  const { canManage, emailConnected, webhookHost, events } = await getGrowthIntegrations();

  return (
    <Page>
      <PageHeader
        title="Growth integrations"
        description={
          <>
            Where Growth sends data outside Console. Nothing here publishes content or emails your
            leads; that always needs a person&rsquo;s approval.
          </>
        }
      />

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Connection
          name="Report emails"
          connected={emailConnected}
          text={
            emailConnected
              ? "Members can have automatic reports sent to their own address on the Reports page."
              : "Automatic reports are saved in Console only."
          }
        />
        <Connection
          name="Automation and CRM"
          connected={webhookHost !== null}
          text={
            webhookHost
              ? `Campaign lifecycle and content approval metadata, plus lead and report events, are sent to ${webhookHost}. Approval events omit the content body.`
              : "Campaigns, leads and reports stay in Console and are not sent to any other system."
          }
        />
      </div>

      {webhookHost && canManage ? (
        <form action={sendTestEvent} className="mt-4">
          <button type="submit" className={buttonClass}>
            Send test event
          </button>
        </form>
      ) : null}

      {events.length > 0 ? (
        <Section title="Events, not delivered first">
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
              >
                <div>
                  <p className="font-medium">
                    {EVENT_NAMES[event.workflowKey] ?? event.workflowKey}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Intl.DateTimeFormat("en", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "UTC",
                    }).format(event.createdAt)}{" "}
                    UTC
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-muted-foreground">
                    {STATUS_NAMES[event.status] ?? event.status}
                    {event.errorCode && event.status !== "cancelled" ? ` (${event.errorCode})` : ""}
                  </span>
                  {event.status === "dead_letter" && webhookHost && canManage ? (
                    <form action={retryGrowthEvent}>
                      <input type="hidden" name="eventId" value={event.id} />
                      <button type="submit" className={buttonClass}>
                        Send again
                      </button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </Page>
  );
}
