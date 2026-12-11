This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

The site uses the NEXORA design language from `@nexora/chrome` (ADR-0018), like onenexora.com and the
docs: the global bar (Developers as its current section) and footer, a local nav of the docs entry
points (`src/lib/nav.ts`, from the docs' own section list in `@nexora/chrome/docs-nav`, which the
bar's search lists first), and the marketing primitives the sites share from
`@nexora/chrome/marketing.css` (section hero, ink code panel, steps, link rows). Inter
Variable is self-hosted through `@nexora/chrome/fonts`, so no font is requested from a third party.
Hosts come from the `NEXT_PUBLIC_*_URL` variables through `createChromeConfig`
(`src/lib/chrome-config.ts`), and the code sample's API origin from `NEXT_PUBLIC_API_URL` through
`apiOrigin()`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
