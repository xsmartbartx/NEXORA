import { Badge, type BadgeVariant, buttonVariants } from "@nexora/ui";
import { buildContentDiff, type ContentDiffLine } from "@/lib/growth/content-diff";
import {
  createGrowthContentRevisionFromForm,
  type listGrowthContentItems,
  requestGrowthApprovalFromForm,
} from "../actions";
import { ContentEvidence } from "./content-evidence";
import { CHANNELS, CONTENT_TYPES, SourcesField, TextField } from "./content-fields";

type ContentItem = Awaited<ReturnType<typeof listGrowthContentItems>>[number];

const STATUS: Record<string, { name: string; variant: BadgeVariant }> = {
  draft: { name: "Draft", variant: "neutral" },
  in_review: { name: "In review", variant: "brand" },
  approved: { name: "Approved", variant: "success" },
  archived: { name: "Archived", variant: "neutral" },
};

const LINE: Record<ContentDiffLine["kind"], { sign: string; className: string }> = {
  same: { sign: " ", className: "text-muted-foreground" },
  added: { sign: "+", className: "bg-success/10 text-success" },
  removed: { sign: "−", className: "bg-destructive/10 text-destructive" },
};

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function Changes({ previous, current }: Readonly<{ previous: string; current: string }>) {
  const diff = buildContentDiff(previous, current);
  if (!diff) {
    return (
      <p className="mt-3 text-xs text-muted-foreground">
        These versions are too long to compare here.
      </p>
    );
  }
  return (
    <pre className="mt-3 rounded-lg bg-muted/40 p-3 text-xs leading-5 break-words whitespace-pre-wrap">
      {diff.map((line, index) => (
        <div key={index} className={LINE[line.kind].className}>
          {LINE[line.kind].sign}
          {line.text || " "}
        </div>
      ))}
    </pre>
  );
}

export function ContentCard({ item }: Readonly<{ item: ContentItem }>) {
  const status = STATUS[item.status] ?? STATUS.draft!;
  const { previousVersion, previousBody, review, version } = item;

  return (
    <article className="min-w-0 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold break-words">{item.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {CONTENT_TYPES[item.contentType]} · {CHANNELS[item.channel]} · Version {version ?? "—"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={status.variant}>{status.name}</Badge>
          {item.versionId && item.status === "draft" ? (
            <form action={requestGrowthApprovalFromForm}>
              <input type="hidden" name="contentVersionId" value={item.versionId} />
              <button type="submit" className={buttonVariants({ size: "sm" })}>
                Request approval
              </button>
            </form>
          ) : null}
        </div>
      </div>

      {review?.reviewNote || review?.status === "rejected" ? (
        <p className="mt-4 rounded-lg bg-muted/50 p-3 text-sm break-words">
          <span className="font-medium">
            {review.status === "rejected" ? "Changes requested" : "Reviewer's note"}
          </span>
          {review.reviewNote ? `: ${review.reviewNote}` : " without a note."}
        </p>
      ) : null}
      {item.status === "archived" ? null : (
        <ContentEvidence
          content={{ ...item, body: item.latestBody }}
          ai={item.ai}
          sources={item.sources}
        />
      )}

      {previousVersion !== null && previousBody !== null ? (
        <details className="mt-4 border-t border-border pt-4">
          <summary className="cursor-pointer text-sm font-medium">
            Changes since version {previousVersion}
          </summary>
          <Changes previous={previousBody} current={item.latestBody} />
        </details>
      ) : null}
      {item.versionId && item.status !== "archived" ? (
        <details className="mt-4 border-t border-border pt-4">
          <summary className="cursor-pointer text-sm font-medium">Read and edit</summary>
          {/* The key remounts the form after a save, so it shows the version that was stored. */}
          <form
            key={item.versionId}
            action={createGrowthContentRevisionFromForm}
            className="mt-4 grid gap-4"
          >
            <input type="hidden" name="contentItemId" value={item.id} />
            <TextField
              label="Text"
              name="body"
              required
              maxLength={50_000}
              rows={12}
              defaultValue={item.latestBody}
            />
            <SourcesField sources={item.sources} />
            <p className="text-xs text-muted-foreground">
              Saving creates version {(version ?? 0) + 1}, which needs its own approval. Earlier
              versions are kept.
            </p>
            <div>
              <button
                type="submit"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Save new version
              </button>
            </div>
          </form>
        </details>
      ) : null}
      <details className="mt-4 border-t border-border pt-4">
        <summary className="cursor-pointer text-sm font-medium">
          Version history ({item.versions.length})
        </summary>
        <ol className="mt-3 grid gap-2 text-xs text-muted-foreground">
          {item.versions.map((entry) => (
            <li key={entry.id}>
              Version {entry.version}, {dateFormat.format(new Date(entry.createdAt))} UTC
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}
