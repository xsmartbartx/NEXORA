import { buttonVariants } from "@nexora/ui";
import { getReportAutomation, saveReportAutomation, setReportEmail } from "./automation-actions";
import { RETENTION_CHOICES } from "./report-window";

const buttonClass = buttonVariants({ variant: "secondary", size: "sm" });

function retentionLabel(days: number | null): string {
  if (days === null) return "Keep all reports";
  return days % 365 === 0
    ? `Delete after ${days / 365} year${days === 365 ? "" : "s"}`
    : `Delete after ${days} days`;
}

const DELIVERY_STATUS: Record<string, string> = {
  pending: "waiting to be sent",
  sent: "sent",
  failed: "could not be delivered",
  skipped: "not sent",
};

export async function ReportAutomation() {
  const automation = await getReportAutomation();
  const { canManage, emailAvailable, emailMe, lastDelivery } = automation;

  return (
    <section className="mt-8 rounded-xl border border-border bg-card p-6">
      <h2 className="font-semibold">Automatic reports</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A weekly report covers Monday to Sunday and a monthly report a calendar month, both in UTC.
        Switching one on creates the report of the last complete period within a few minutes.
      </p>
      {/* The key remounts the form after a save: React resets a <select> to its first default. */}
      <form
        key={`${automation.weekly}-${automation.monthly}-${automation.retentionDays}`}
        action={saveReportAutomation}
        className="mt-5"
      >
        <fieldset disabled={!canManage} className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <legend className="sr-only">Automatic report settings</legend>
          <label className="flex items-center gap-2 py-2 text-sm">
            <input type="checkbox" name="weekly" defaultChecked={automation.weekly} />
            Weekly report
          </label>
          <label className="flex items-center gap-2 py-2 text-sm">
            <input type="checkbox" name="monthly" defaultChecked={automation.monthly} />
            Monthly report
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Keeping reports</span>
            <select
              name="retentionDays"
              defaultValue={automation.retentionDays ?? ""}
              className="rounded-lg border border-border bg-background px-3 py-2"
            >
              {RETENTION_CHOICES.map((days) => (
                <option key={days ?? "all"} value={days ?? ""}>
                  {retentionLabel(days)}
                </option>
              ))}
            </select>
          </label>
          {canManage ? (
            <button type="submit" className={buttonClass}>
              Save
            </button>
          ) : null}
        </fieldset>
      </form>
      <p className="mt-3 text-xs text-muted-foreground">
        {canManage
          ? "Deleting applies to every report older than the limit, including existing ones, and cannot be undone."
          : "Only organisation admins can change these settings."}
      </p>

      <div className="mt-6 border-t border-border pt-5">
        <h3 className="text-sm font-semibold">Reports by email</h3>
        {emailAvailable || emailMe ? (
          <form action={setReportEmail} className="mt-2 flex flex-wrap items-center gap-4">
            <input type="hidden" name="emailMe" value={emailMe ? "off" : "on"} />
            <p className="text-sm text-muted-foreground">
              {emailMe
                ? "Automatic reports are sent to your account's email address."
                : "Get each automatic report at your account's email address. This applies to you only."}
            </p>
            <button type="submit" className={buttonClass}>
              {emailMe ? "Stop emails" : "Email me reports"}
            </button>
          </form>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            Email delivery is not set up yet. Reports appear on this page.
          </p>
        )}
        {lastDelivery ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Last email to you:{" "}
            {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(
              lastDelivery.sentAt ?? lastDelivery.createdAt,
            )}
            , {DELIVERY_STATUS[lastDelivery.status] ?? lastDelivery.status}.
          </p>
        ) : null}
      </div>
    </section>
  );
}
