/** Whether `value` is a real calendar day written as YYYY-MM-DD. */
export function isPlanDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function isPublishedAddress(value: string): boolean {
  return value.length <= 2000 && URL.canParse(value) && new URL(value).protocol === "https:";
}

/** Items with a planned day, earliest first; `late` once that day is over. */
export function publishingPlan<Item extends { title: string; plannedFor: string | null }>(
  items: Item[],
  today: string,
): (Item & { plannedFor: string; late: boolean })[] {
  return items
    .flatMap((item) =>
      item.plannedFor === null
        ? []
        : [{ ...item, plannedFor: item.plannedFor, late: item.plannedFor < today }],
    )
    .sort(
      (a, b) => a.plannedFor.localeCompare(b.plannedFor) || a.title.localeCompare(b.title, "en"),
    );
}
