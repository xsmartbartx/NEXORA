/**
 * Checks of a content version that need no judgement, shown to its author and its reviewer. They
 * advise and never block: a person decides whether the content is approved.
 */
export interface ContentToCheck {
  title: string;
  body: string;
  /** What search results show under the title; only articles and landing pages have one. */
  searchDescription: string | null;
  contentType: string;
  channel: string;
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const count = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;

/** Characters as X counts them: every link is 23, whatever its length. */
function xLength(body: string): number {
  return [...body.replace(/https?:\/\/\S+/g, "x".repeat(23))].length;
}

function postLength({ body, channel, contentType }: ContentToCheck): string[] {
  if (contentType !== "social_post") return [];
  const [name, length, limit] =
    channel === "x"
      ? ["X", xLength(body), 280]
      : channel === "linkedin"
        ? ["LinkedIn", [...body].length, 3000]
        : ["", 0, 0];
  if (length <= limit) return [];
  return [`The post has ${length} characters; ${name} allows ${limit}.`];
}

/** Whether people find this content through a search engine. */
export function isSearchContent(contentType: string): boolean {
  return contentType === "article" || contentType === "landing_page";
}

function searchBasics(content: ContentToCheck): string[] {
  const { title, body, contentType, searchDescription } = content;
  if (!isSearchContent(contentType)) return [];
  const found: string[] = [];
  // Search results cut a title at about 60 characters.
  if (title.length > 60) {
    found.push(`The title has ${title.length} characters; search results show about 60.`);
  }

  if (!searchDescription) {
    found.push("There is no search description, the text under the title in search results.");
  } else if (searchDescription.length > 160) {
    found.push(
      `The search description has ${searchDescription.length} characters; about 160 are shown.`,
    );
  }

  const headings = [...body.matchAll(/^(#{1,6})[ \t]+\S/gm)].map((match) => match[1]!.length);
  const total = words(body);
  if (contentType === "article" && total < 300) {
    found.push(`The article has ${count(total, "word", "words")}. Is the topic fully covered?`);
  }
  if (total >= 300 && headings.length === 0) {
    found.push("There are no headings. Split the text with lines that start with ##.");
  }
  if (headings.filter((level) => level === 1).length > 1) {
    found.push("There is more than one main heading (#). Use ## for the sections.");
  }
  if (headings.some((level, index) => index > 0 && level > headings[index - 1]! + 1)) {
    found.push("A heading skips a level, for example from ## to ####.");
  }

  const images = [...body.matchAll(/!\[([^[\]\n]*)\]\(/g)];
  const undescribed = images.filter((match) => !match[1]!.trim()).length;
  if (undescribed > 0) {
    found.push(`${count(undescribed, "image has", "images have")} no description (alt text).`);
  }
  if (!/(?<!!)\[[^[\]\n]+\]\([^()\s]+\)|https?:\/\//.test(body)) {
    found.push("There is no link. Point readers to the next step or a related page.");
  }
  return found;
}

export function checkContent(content: ContentToCheck): string[] {
  const unverified = content.body.match(/\[VERIFY\b/gi)?.length ?? 0;
  return [
    ...(unverified > 0
      ? [`${count(unverified, "fact is", "facts are")} still marked [VERIFY] in the text.`]
      : []),
    ...postLength(content),
    ...(content.contentType === "email" && content.title.length > 60
      ? [`The subject has ${content.title.length} characters; phones show about 40 to 60.`]
      : []),
    ...searchBasics(content),
  ];
}
