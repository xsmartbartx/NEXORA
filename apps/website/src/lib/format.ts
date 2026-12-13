const words = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
];

/** "Eight" for 8: a count at the start of a headline, in words up to twelve. */
export function countWord(count: number): string {
  return words[count] ?? String(count);
}

/** The host of a URL ("status.onenexora.com"), or the input when it is not one. */
export function hostOf(href: string): string {
  try {
    return new URL(href).host;
  } catch {
    return href;
  }
}
