/**
 * JSON for a `<script>` block. `<` is written as `\u003c`, which JSON parsers read back as the
 * same character, so no value can end the script element early.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Renders a single `application/ld+json` block. `data` is structured data we construct ourselves. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
