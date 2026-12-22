# Content Studio and approvals

**Console → Growth → Content Studio** holds drafts of posts, articles, emails, video scripts and pages.
**Approvals** is where a person approves one exact version or asks for changes. Neither publishes or
sends anything.

- **Versions:** every save is a new version, and each version needs its own approval. A saved change
  withdraws the approval request of the version before it.
- **Reviewer's note:** shown to the author on the content item until a new version is saved. All decisions
  stay in the list on the Approvals page.
- **Sources:** one per line, a link or a short note, kept with the version they belong to
  (`growth_content_versions.source_refs`).
- **AI drafts** are marked as such, with the model, and stay marked after a person edits them. The relay
  allows 1,024 output tokens (`GATEWAY_MAX_OUTPUT_TOKENS`), so the prompt asks for about 500 words; a draft
  that still hits the limit says that it stops before its end.

- **Plan:** an item can have a planned day, listed at the top of Content Studio. It is a reminder only.
- **Published:** once a version is approved and a person has published it, they record that with its
  address. The item keeps which version went out, also after a newer draft is saved.
- **Search description** of an article or landing page belongs to the version, so its approval covers it.
- **Archive:** an archived item leaves the plan. Restoring it makes it a draft that needs a new approval.

## Checks

`apps/console/src/lib/growth/content-checks.ts` runs on each view and needs no AI. The checks advise and
never block an approval:

| Content                 | What is checked                                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| All                     | Facts still marked `[VERIFY]`                                                                                                                         |
| Posts on X and LinkedIn | Length: 280 characters with each link counted as 23, and 3,000                                                                                        |
| Email                   | Length of the subject                                                                                                                                 |
| Articles, landing pages | Title length, search description, headings (present, one main heading, no skipped level), image descriptions, at least one link, length of an article |
