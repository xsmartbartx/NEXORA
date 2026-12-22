export interface ContentDiffLine {
  kind: "same" | "added" | "removed";
  text: string;
}

/** The lines two versions share, lost and gained; null when either is too long to compare. */
export function buildContentDiff(previous: string, current: string): ContentDiffLine[] | null {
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
