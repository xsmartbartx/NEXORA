import { describe, expect, it } from "vitest";
import { checkContent, type ContentToCheck } from "./content-checks";

const post: ContentToCheck = {
  title: "Launch",
  body: "We are live.",
  searchDescription: null,
  contentType: "social_post",
  channel: "x",
};
const section = "word ".repeat(200);
const article: ContentToCheck = {
  title: "How to read a pentest report",
  body: `${section}\n\n## Findings\n\n${section}\n\n### Severity\n\n[Pricing](https://onenexora.com/pricing)`,
  searchDescription: "What each part of a pentest report means and what to fix first.",
  contentType: "article",
  channel: "website",
};

describe("checkContent", () => {
  it("finds nothing in a good post or article", () => {
    expect(checkContent(post)).toEqual([]);
    expect(checkContent(article)).toEqual([]);
  });

  it("counts the facts that still need checking", () => {
    const body = "Saves [VERIFY] hours. Used by [verify: number] teams.";
    expect(checkContent({ ...post, body })).toEqual([
      "2 facts are still marked [VERIFY] in the text.",
    ]);
  });

  it("counts a link on X as 23 characters and an emoji as one", () => {
    const link = `https://onenexora.com/${"a".repeat(200)}`;
    expect(checkContent({ ...post, body: `${"🚀".repeat(256)} ${link}` })).toEqual([]);
    expect(checkContent({ ...post, body: `${"🚀".repeat(257)} ${link}` })).toEqual([
      "The post has 281 characters; X allows 280.",
    ]);
  });

  it("limits posts, not scripts, and only where the channel has a limit", () => {
    const body = "a".repeat(3001);
    expect(checkContent({ ...post, channel: "linkedin", body })).toHaveLength(1);
    expect(checkContent({ ...post, channel: "other", body })).toEqual([]);
    expect(checkContent({ ...post, contentType: "video_script", body })).toEqual([]);
  });

  it("warns about a long email subject", () => {
    const email = { ...post, contentType: "email", channel: "email" };
    expect(checkContent({ ...email, title: "a".repeat(61) })).toHaveLength(1);
  });

  it.each([
    [{ title: "a".repeat(61) }, /title has 61/],
    [{ searchDescription: null }, /no search description/],
    [{ searchDescription: "a".repeat(161) }, /description has 161/],
    [{ body: "Short, see https://onenexora.com." }, /3 words/],
    [{ body: `${section}${section} https://onenexora.com` }, /no headings/],
    [{ body: `# One\n${article.body}\n# Two` }, /more than one main heading/],
    [{ body: `${article.body}\n\n##### Deep` }, /skips a level/],
    [{ body: `${article.body}\n![](a.png)` }, /1 image has no description/],
    [{ body: `${section}\n## Findings\n${section}\n![Chart](a.png)` }, /no link/],
  ])("finds one thing in article %#", (change, message) => {
    const found = checkContent({ ...article, ...change });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(message);
  });

  it("expects no minimum length from a landing page", () => {
    const body = "Start today: https://onenexora.com";
    expect(checkContent({ ...article, contentType: "landing_page", body })).toEqual([]);
  });
});
