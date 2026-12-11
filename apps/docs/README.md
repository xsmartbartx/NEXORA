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

The docs use the NEXORA design language from `@nexora/chrome` (ADR-0018): the global bar and footer, a
docs local nav and side nav (both list the sections in `src/lib/nav.ts`, which the bar's search lists
first; a section is added or renamed in `@nexora/chrome/docs-nav`, the list developers.onenexora.com
links into too), and Inter Variable self-hosted through `@nexora/chrome/fonts`, so no font is
requested from a third party. Article type is `@tailwindcss/typography`'s `prose` on the tokens
(`src/app/docs.css`). Put a table in `<TableScroll label="…">` (`src/components/table-scroll.tsx`),
so on a narrow screen it scrolls inside its own frame, not the page, and the keyboard can scroll it.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
