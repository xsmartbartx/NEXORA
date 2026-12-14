import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { getAllProducts } from "@nexora/registry";
import {
  createGrowthContentDraftFromForm,
  createGrowthContentRevisionFromForm,
  generateGrowthContentDraftFromForm,
  listGrowthCampaigns,
  listGrowthContentItems,
  requestGrowthApprovalFromForm,
} from "../actions";

export const metadata: Metadata = {
  title: "Growth Content Studio",
};

type ContentDiffLine = {
  kind: "same" | "added" | "removed";
  text: string;
};

function buildContentDiff(previous: string, current: string): ContentDiffLine[] | null {
  const oldLines = previous.split("\n");
  const newLines = current.split("\n");
  const maxLines = 400;

  if (oldLines.length > maxLines || newLines.length > maxLines) return null;

  const rows = oldLines.length + 1;
  const columns = newLines.length + 1;
  const lcs = Array.from({ length: rows }, () => new Uint16Array(columns));

  for (let i = oldLines.length - 1; i >= 0; i -= 1) {
    for (let j = newLines.length - 1; j >= 0; j -= 1) {
      lcs[i][j] =
        oldLines[i] === newLines[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const diff: ContentDiffLine[] = [];
  let i = 0;
  let j = 0;

  while (i < oldLines.length && j < newLines.length) {
    if (oldLines[i] === newLines[j]) {
      diff.push({ kind: "same", text: oldLines[i] });
      i += 1;
      j += 1;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      diff.push({ kind: "removed", text: oldLines[i] });
      i += 1;
    } else {
      diff.push({ kind: "added", text: newLines[j] });
      j += 1;
    }
  }

  while (i < oldLines.length) {
    diff.push({ kind: "removed", text: oldLines[i] });
    i += 1;
  }
  while (j < newLines.length) {
    diff.push({ kind: "added", text: newLines[j] });
    j += 1;
  }

  return diff;
}

export default async function GrowthContentPage() {
  await requireOrg();
  const [campaigns, items] = await Promise.all([listGrowthCampaigns(), listGrowthContentItems()]);
  const products = getAllProducts();

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10">
      <p className="text-sm font-medium text-link">Growth Engine</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Content Studio</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Create versioned content drafts tied to a campaign or product. This workspace stores drafts
        only; it does not publish or distribute content.
      </p>

      <section className="mt-8 rounded-xl border border-border bg-card p-6">
        <div>
          <h2 className="font-semibold">AI draft generator</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Generate a first draft through the NEXORA AI Gateway. Output is saved as version 1 and
            must pass the normal approval workflow before any external use.
          </p>
        </div>
        <form action={generateGrowthContentDraftFromForm} className="mt-4 grid gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Draft title</span>
              <input
                name="title"
                required
                maxLength={200}
                className="rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Content type</span>
              <select
                name="contentType"
                required
                defaultValue="social_post"
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="social_post">Social post</option>
                <option value="article">Article</option>
                <option value="email">Email</option>
                <option value="video_script">Video script</option>
                <option value="landing_page">Landing page</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Target channel</span>
              <select
                name="channel"
                required
                defaultValue="linkedin"
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="linkedin">LinkedIn</option>
                <option value="youtube">YouTube</option>
                <option value="website">Website / SEO</option>
                <option value="email">Email</option>
                <option value="x">X</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Campaign (optional)</span>
              <select
                name="campaignId"
                defaultValue=""
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="">No campaign</option>
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm md:col-span-2">
              <span className="font-medium">Product (optional)</span>
              <select
                name="productSlug"
                defaultValue=""
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="">No product association</option>
                {products.map((product) => (
                  <option key={product.id} value={product.slug}>
                    {product.short_name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Creative brief</span>
            <textarea
              name="brief"
              required
              maxLength={8000}
              rows={6}
              className="rounded-lg border border-border bg-background px-3 py-2"
              placeholder="Describe the audience, objective, key message, evidence and desired call to action."
            />
          </label>
          <div>
            <button
              type="submit"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Generate draft
            </button>
          </div>
        </form>
      </section>

      <section className="mt-8 rounded-xl border border-border bg-card p-6">
        <h2 className="font-semibold">Create content manually</h2>
        <form action={createGrowthContentDraftFromForm} className="mt-4 grid gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Title</span>
              <input
                name="title"
                required
                maxLength={200}
                className="rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Content type</span>
              <select
                name="contentType"
                required
                defaultValue="social_post"
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="social_post">Social post</option>
                <option value="article">Article</option>
                <option value="email">Email</option>
                <option value="video_script">Video script</option>
                <option value="landing_page">Landing page</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Channel</span>
              <select
                name="channel"
                required
                defaultValue="linkedin"
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="linkedin">LinkedIn</option>
                <option value="youtube">YouTube</option>
                <option value="website">Website / SEO</option>
                <option value="email">Email</option>
                <option value="x">X</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Campaign (optional)</span>
              <select
                name="campaignId"
                defaultValue=""
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="">No campaign</option>
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm md:col-span-2">
              <span className="font-medium">NEXORA product (optional)</span>
              <select
                name="productSlug"
                defaultValue=""
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="">No product association</option>
                {products.map((product) => (
                  <option key={product.id} value={product.slug}>
                    {product.short_name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Draft body</span>
            <textarea
              name="body"
              required
              maxLength={50000}
              rows={10}
              className="rounded-lg border border-border bg-background px-3 py-2"
              placeholder="Write or paste the first draft. This content is stored as a versioned draft and is not published."
            />
          </label>
          <div>
            <button
              type="submit"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Save version 1 draft
            </button>
          </div>
        </form>
      </section>

      <section className="mt-10">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Content library</h2>
          <span className="text-xs text-muted-foreground">{items.length} items</span>
        </div>
        {items.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-border p-8 text-center">
            <p className="font-medium">No content drafts yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              New drafts will appear here with their version and approval state.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-3">
            {items.map((item) => (
              <article key={item.id} className="rounded-xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{item.title}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.contentType.replaceAll("_", " ")} · {item.channel} · Version{" "}
                      {item.version ?? "—"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs capitalize">
                      {item.status.replaceAll("_", " ")}
                    </span>
                    {item.versionId && item.status !== "in_review" && item.status !== "approved" ? (
                      <form action={requestGrowthApprovalFromForm}>
                        <input type="hidden" name="contentVersionId" value={item.versionId} />
                        <button
                          type="submit"
                          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium"
                        >
                          Request approval
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>
                {item.previousVersion !== null && item.previousBody !== null ? (
                  <details className="mt-3 rounded-lg border border-border p-4">
                    <summary className="cursor-pointer text-sm font-medium">
                      Compare v{item.previousVersion} with v{item.version}
                    </summary>
                    {(() => {
                      const diff = buildContentDiff(item.previousBody, item.latestBody);
                      return diff ? (
                        <div className="mt-3 overflow-x-auto rounded-lg bg-muted/40 p-3">
                          <p className="mb-2 text-xs text-muted-foreground">
                            Removed lines are marked with − and additions with +.
                          </p>
                          <pre className="text-xs leading-5">
                            {diff.map((line, index) => (
                              <div
                                key={index}
                                className={
                                  line.kind === "added"
                                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                    : line.kind === "removed"
                                      ? "bg-red-500/10 text-red-700 dark:text-red-300"
                                      : "text-muted-foreground"
                                }
                              >
                                {line.kind === "added" ? "+" : line.kind === "removed" ? "−" : " "}
                                {line.text || " "}
                              </div>
                            ))}
                          </pre>
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-muted-foreground">
                          This comparison exceeds the 400-line preview limit. Open the version
                          history to review the saved versions.
                        </p>
                      );
                    })()}
                  </details>
                ) : null}
                {item.versionId ? (
                  <details className="mt-4 rounded-lg border border-border p-4">
                    <summary className="cursor-pointer text-sm font-medium">
                      Version history · {item.versions.length} versions
                    </summary>
                    <div className="mt-4 grid gap-4">
                      <ol className="grid gap-2 text-xs text-muted-foreground">
                        {item.versions.map((version) => (
                          <li key={version.id}>
                            Version {version.version} ·{" "}
                            {new Date(version.createdAt).toLocaleString()}
                          </li>
                        ))}
                      </ol>
                      <form action={createGrowthContentRevisionFromForm} className="grid gap-3">
                        <input type="hidden" name="contentItemId" value={item.id} />
                        <label className="grid gap-1.5 text-sm">
                          <span className="font-medium">Create a new immutable version</span>
                          <textarea
                            name="body"
                            required
                            maxLength={50000}
                            rows={8}
                            defaultValue={item.latestBody}
                            className="rounded-lg border border-border bg-background px-3 py-2"
                          />
                        </label>
                        <p className="text-xs leading-5 text-muted-foreground">
                          Saving creates version {(item.version ?? 0) + 1}. Pending approvals for
                          older versions are withdrawn; previous versions and decisions remain in
                          the audit history. The new version is not approved or published.
                        </p>
                        <div>
                          <button
                            type="submit"
                            className="rounded-lg border border-border px-3 py-2 text-xs font-medium"
                          >
                            Save new version
                          </button>
                        </div>
                      </form>
                    </div>
                  </details>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
