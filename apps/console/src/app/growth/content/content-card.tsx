import { Badge, type BadgeVariant, buttonVariants } from "@nexora/ui";
import { isSearchContent } from "@/lib/growth/content-checks";
import { buildContentDiff, type ContentDiffLine } from "@/lib/growth/content-diff";
import {
  createGrowthContentRevisionFromForm,
  type listGrowthContentItems,
  requestGrowthApprovalFromForm,
} from "../actions";
import { ContentEvidence } from "./content-evidence";
import { CHANNELS, CONTENT_TYPES, inputClass, SourcesField, TextField } from "./content-fields";
import {
  archiveContent,
  planContent,
  recordContentPublished,
  restoreContent,
} from "./plan-actions";

type ContentItem = Awaited<ReturnType<typeof listGrowthContentItems>>[number];

export const CONTENT_STATUS: Record<string, { name: string; variant: BadgeVariant }> = {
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

const smallButton = buttonVariants({ variant: "secondary", size: "sm" });

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const dayFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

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

/** When the item should go out, where it was published, and putting it away. */
function Plan({ item }: Readonly<{ item: ContentItem }>) {
  const itemId = <input type="hidden" name="contentItemId" value={item.id} />;
  if (item.status === "archived") {
    return (
      <form action={restoreContent} className="mt-4">
        {itemId}
        <button type="submit" className={smallButton}>
          Restore as draft
        </button>
      </form>
    );
  }
  return (
    <details className="mt-4 border-t border-border pt-4">
      <summary className="cursor-pointer text-sm font-medium">Plan and publish</summary>
      <div className="mt-4 grid gap-5">
        <form
          key={item.plannedFor}
          action={planContent}
          className="flex flex-wrap items-end gap-3 text-sm"
        >
          {itemId}
          <label className="grid gap-1.5">
            <span className="font-medium">Planned day</span>
            <input
              type="date"
              name="plannedFor"
              defaultValue={item.plannedFor ?? ""}
              className={inputClass}
            />
          </label>
          <button type="submit" className={smallButton}>
            Save day
          </button>
        </form>
        {item.status === "approved" ? (
          <form action={recordContentPublished} className="flex flex-wrap items-end gap-3 text-sm">
            {itemId}
            <label className="grid min-w-0 flex-1 gap-1.5">
              <span className="font-medium">Address after you publish it (optional)</span>
              <input
                type="url"
                name="publishedUrl"
                pattern="https://.+"
                title="An address that starts with https://"
                maxLength={2000}
                className={inputClass}
              />
            </label>
            <button type="submit" className={smallButton}>
              Mark as published
            </button>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">
            Once this version is approved and you have published it, you can record that here.
          </p>
        )}
        {item.status === "in_review" ? null : (
          <form action={archiveContent}>
            {itemId}
            <button type="submit" className={smallButton}>
              Archive
            </button>
          </form>
        )}
      </div>
    </details>
  );
}

export function ContentCard({ item }: Readonly<{ item: ContentItem }>) {
  const status = CONTENT_STATUS[item.status] ?? CONTENT_STATUS.draft!;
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

      {item.publishedAt ? (
        <p className="mt-3 text-sm break-words">
          Version {item.publishedVersion} published {dayFormat.format(item.publishedAt)}
          {item.publishedUrl ? (
            <>
              :{" "}
              <a
                href={item.publishedUrl}
                target="_blank"
                rel="noreferrer"
                className="text-link hover:underline"
              >
                {item.publishedUrl}
              </a>
            </>
          ) : (
            "."
          )}
        </p>
      ) : null}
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
            {isSearchContent(item.contentType) ? (
              <TextField
                label="Search description"
                name="searchDescription"
                rows={2}
                maxLength={500}
                defaultValue={item.searchDescription ?? ""}
                hint="One or two sentences under the title in search results, up to about 160 characters."
              />
            ) : null}
            <SourcesField sources={item.sources} />
            <p className="text-xs text-muted-foreground">
              Saving creates version {(version ?? 0) + 1}, which needs its own approval. Earlier
              versions are kept.
            </p>
            <div>
              <button type="submit" className={smallButton}>
                Save new version
              </button>
            </div>
          </form>
        </details>
      ) : null}
      <Plan item={item} />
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
