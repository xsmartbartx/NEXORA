import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { Badge, buttonVariants, Page, PageHeader, Section } from "@nexora/ui";
import {
  approveGrowthApproval,
  listGrowthReviews,
  listPendingGrowthApprovals,
  rejectGrowthApproval,
} from "../actions";
import { ContentEvidence } from "../content/content-evidence";
import { CHANNELS, CONTENT_TYPES } from "../content/content-fields";

export const metadata: Metadata = {
  title: "Growth approvals",
};

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function GrowthApprovalsPage() {
  await requireOrg();
  const [approvals, reviews] = await Promise.all([
    listPendingGrowthApprovals(),
    listGrowthReviews(),
  ]);

  return (
    <Page>
      <PageHeader
        title="Approvals"
        description="An approval covers one exact version. If the text changes, the new version needs its own. Approving does not publish or send anything."
      />

      <Section
        title="Waiting for review"
        action={<span className="text-xs text-muted-foreground">{approvals.length} waiting</span>}
      >
        {approvals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <p className="font-medium">Nothing to review</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Content sent for approval from Content Studio appears here.
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            {approvals.map((approval) => (
              <article
                key={approval.id}
                className="min-w-0 rounded-xl border border-border bg-card p-5"
              >
                <h3 className="font-semibold break-words">{approval.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {CONTENT_TYPES[approval.contentType]} · {CHANNELS[approval.channel]} · Version{" "}
                  {approval.version} · Requested{approval.requestedByMe ? " by you" : ""}{" "}
                  {dateFormat.format(new Date(approval.requestedAt))} UTC
                </p>
                <ContentEvidence content={approval} ai={approval.ai} sources={approval.sources} />
                {approval.searchDescription ? (
                  <p className="mt-4 text-sm break-words">
                    <span className="font-medium">Search description:</span>{" "}
                    {approval.searchDescription}
                  </p>
                ) : null}
                <pre className="mt-4 max-h-96 overflow-auto rounded-lg bg-muted/50 p-4 text-sm break-words whitespace-pre-wrap">
                  {approval.body}
                </pre>
                <form action={approveGrowthApproval} className="mt-4 grid gap-3">
                  <input type="hidden" name="approvalId" value={approval.id} />
                  <label className="grid gap-1.5 text-sm">
                    <span className="font-medium">Note to the author (optional)</span>
                    <textarea
                      name="reviewNote"
                      rows={2}
                      maxLength={2000}
                      className="min-w-0 rounded-lg border border-border bg-background px-3 py-2"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" className={buttonVariants()}>
                      Approve version {approval.version}
                    </button>
                    <button
                      type="submit"
                      formAction={rejectGrowthApproval}
                      className={buttonVariants({ variant: "secondary" })}
                    >
                      Request changes
                    </button>
                  </div>
                </form>
              </article>
            ))}
          </div>
        )}
      </Section>

      {reviews.length > 0 ? (
        <Section title="Recent decisions">
          <ul className="divide-y divide-border rounded-xl border border-border bg-card px-5">
            {reviews.map((review) => (
              <li key={review.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium break-words">
                    {review.title}, version {review.version}
                  </p>
                  <p className="text-xs break-words text-muted-foreground">
                    {review.reviewedAt ? `${dateFormat.format(review.reviewedAt)} UTC` : null}
                    {review.reviewNote ? ` · ${review.reviewNote}` : null}
                  </p>
                </div>
                <Badge variant={review.status === "approved" ? "success" : "warning"}>
                  {review.status === "approved" ? "Approved" : "Changes requested"}
                </Badge>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </Page>
  );
}
