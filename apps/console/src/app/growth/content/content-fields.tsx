import { getAllProducts } from "@nexora/registry";

export const inputClass = "min-w-0 rounded-lg border border-border bg-background px-3 py-2";

export const CONTENT_TYPES: Record<string, string> = {
  social_post: "Social post",
  article: "Article",
  email: "Email",
  video_script: "Video script",
  landing_page: "Landing page",
};

export const CHANNELS: Record<string, string> = {
  linkedin: "LinkedIn",
  youtube: "YouTube",
  website: "Website",
  email: "Email",
  x: "X",
  other: "Other",
};

function Select({
  label,
  name,
  options,
  empty,
}: Readonly<{
  label: string;
  name: string;
  options: [value: string, name: string][];
  empty?: string;
}>) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <select name={name} required={!empty} className={inputClass}>
        {empty ? <option value="">{empty}</option> : null}
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** What every new content item needs, whether a person or the AI writes its first version. */
export function ContentFields({
  campaigns,
}: Readonly<{ campaigns: { id: string; name: string }[] }>) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <label className="grid gap-1.5 text-sm md:col-span-2">
        <span className="font-medium">Title</span>
        <input name="title" required maxLength={200} className={inputClass} />
        <span className="text-xs text-muted-foreground">
          The headline of an article or page, or the subject of an email.
        </span>
      </label>
      <Select label="Content type" name="contentType" options={Object.entries(CONTENT_TYPES)} />
      <Select label="Channel" name="channel" options={Object.entries(CHANNELS)} />
      <Select
        label="Campaign (optional)"
        name="campaignId"
        empty="No campaign"
        options={campaigns.map((campaign) => [campaign.id, campaign.name])}
      />
      <Select
        label="NEXORA product (optional)"
        name="productSlug"
        empty="No product"
        options={getAllProducts().map((product) => [product.slug, product.short_name])}
      />
    </div>
  );
}

export function TextField({
  label,
  hint,
  ...props
}: Readonly<{ label: string; hint?: string }> & React.ComponentProps<"textarea">) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <textarea {...props} className={inputClass} />
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function SourcesField({ sources = [] }: Readonly<{ sources?: string[] }>) {
  return (
    <TextField
      label="Sources (optional)"
      name="sources"
      rows={3}
      maxLength={15_000}
      defaultValue={sources.join("\n")}
      hint="One per line: a link or a short note. The reviewer sees them next to the text."
    />
  );
}
