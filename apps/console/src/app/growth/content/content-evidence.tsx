import { checkContent, type ContentToCheck } from "@/lib/growth/content-checks";
import type { AiDraftRef } from "@/lib/growth/content-sources";

/** What the author and the reviewer should look at before the content is approved. */
export function ContentEvidence({
  content,
  ai,
  sources,
}: Readonly<{ content: ContentToCheck; ai: AiDraftRef | null; sources: string[] }>) {
  const checks = [
    ...(ai?.truncated ? ["The AI draft reached its length limit and stops before its end."] : []),
    ...checkContent(content),
  ];

  return (
    <div className="mt-4 grid gap-3 text-sm">
      {checks.length > 0 ? (
        <div className="rounded-lg bg-warning/10 p-3">
          <p className="font-medium text-warning">Worth checking</p>
          <ul className="mt-1 list-disc pl-5">
            {checks.map((check) => (
              <li key={check}>{check}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {ai ? <p className="text-muted-foreground">Based on an AI draft ({ai.model}).</p> : null}
      {sources.length > 0 ? (
        <div>
          <p className="font-medium">Sources</p>
          <ul className="mt-1 list-disc pl-5 break-words text-muted-foreground">
            {sources.map((source) => (
              <li key={source}>
                {/^https?:\/\/\S+$/.test(source) ? (
                  <a
                    href={source}
                    target="_blank"
                    rel="noreferrer nofollow"
                    className="text-link hover:underline"
                  >
                    {source}
                  </a>
                ) : (
                  source
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
