# Launch plan: marketing and finance (January 2027)

**Status:** Proposal, written 18 December 2026 for the 1 January 2027 launch.
**Scope:** How to get the first paying organisations, and a simple model of
pricing, revenue and costs. Prices come from `packages/billing/src/plans.ts`
and `/pricing`; product facts from the registry; effectiveness figures from
`/proof` (`packages/registry/src/data/proof.ts`).

Rule for everything below, as for the site: say only what has been measured
or built. No invented customers, quotes, logos or "trusted by" counts. Where a
number here is an assumption, it says so.

---

## 1. Positioning

**One line:** NEXORA is a set of focused AI, security and cloud tools on one
account, and every product shows its measured results and its
limits.

**Why someone buys.** Most small security and AI tools ask you to trust a
marketing page. NEXORA publishes how each product was measured, what it
catches and what it misses (`/proof`), with the source and commit. That
honesty is the differentiator for a technical buyer, who distrusts claims.

**Who buys first** (ranked by how fast they can pay with a card):

| Segment                                       | Pain                                                     | Lead products        | Entry plan                           |
| --------------------------------------------- | -------------------------------------------------------- | -------------------- | ------------------------------------ |
| Small dev teams (2 to 20 engineers) on GitHub | Reviews are slow, risky merges slip through              | CodeReviewer, Vigilo | CodeReviewer Pro $39, Vigilo Pro $29 |
| Startups shipping AI features                 | Provider keys copied everywhere, data leaks into prompts | Secure AI Gateway    | Gateway Starter $19 to Pro $59       |
| Small ops / SRE teams                         | Too many log lines, cloud misconfigurations              | Linegist, CSPM       | Linegist Pro $29, CSPM Pro $49       |
| Agencies building client sites                | Need a security and GDPR report per client               | Vigilo               | Vigilo Pro $29                       |
| Analysts, finance teams                       | Spreadsheet reports nobody trusts                        | Prism, AUREX         | Prism Pro $49, AUREX Pro $29         |
| Companies with their own network              | Need an auditable firewall with human-approved rules     | NeuraWall            | NeuraWall Pro $149 (sales-led above) |

## 2. Message per product, built on measured proof

Each headline below is backed by a `/proof` result. Keep the limit next to it.

- **Linegist:** "Paste 5,000 log lines, read 10." Proof: 10 of 10 planted
  incidents surfaced, 0 of 5,000 routine lines flagged (synthetic benchmark).
- **CSPM:** "Public buckets, open SSH, admin IAM policies: caught." Proof:
  16 of 16 labelled misconfigurations, 0 false alarms. Limit: four resource
  types, pasted config.
- **Secure AI Gateway:** "Spots card numbers and API keys before a call reaches the
  model." Proof: 14 of 14 benchmarked sensitive values and 20 of 20 injection
  attempts flagged; your policy decides whether a flagged call is masked,
  blocked or logged.
  Limit: 0 of 18 harmless prompts flagged in the benchmark, but injection checks match known
  phrasings and new ones can slip through; policy decides what happens to a flagged call.
- **Vigilo:** "A security and GDPR report for any URL, with fixes you can
  paste." Proof: 57 checks, 0 false alarms on a hardened site, the flagship
  leaked-key check fires on a misconfigured one.
  Limit: two hand-built evidence fixtures, not live scans of real sites.
- **NeuraWall:** "An AI-assisted firewall that cannot block on its own."
  Proof: 42 of 43 evasion techniques detected and 0 false alarms on 58 legitimate
  look-alike requests; the one miss is published with its reason.
- **AUREX:** "Every number shows its source." Proof: 100% of cited figures
  re-verified against evidence, 0 of 5 planted injections leaked.
  Limit: offline evidence engine on demonstration companies, not live market
  data or a language model.
- **Prism:** "Imports that don't lie." Proof: 0 of 61 columns silently misread
  across 17 messy exports; 6 are shown with a warning for a person to decide.
  Limit: synthetic files built to look like real exports.
- **OmniFlow:** "Workflows that survive a crash." Proof: 33 of 33 workflows
  recovered correctly after a hard kill mid-step or mid-rollback, with each
  external effect happening once. Limit: a simulated external API, not real
  integrations or load.
- **CodeReviewer:** lead with the free plan and the product demo. Its proof
  today is a passing test suite only; do not claim review accuracy until that
  benchmark exists (it needs paid model calls to run).

## 3. Channels, in order of expected return

1. **The proof page as the hook.** Publish `/proof` and write one technical
   post per benchmark ("We benchmarked our log analyser and found our own
   bug"). Developers share honest benchmark write-ups; they do not share ads.
2. **Developer communities.** Show HN for Vigilo or Gateway (one launch, a
   weekday morning US time), r/devops, r/selfhosted (Prism, OmniFlow),
   r/netsec (NeuraWall evasion report), Polish groups (4programmers,
   Wykop/Mikroblog #programowanie, local meetups).
3. **GitHub Marketplace listing for CodeReviewer.** Buyers are already there
   and pay by card.
4. **Free tools as top of funnel.** A free Vigilo scan and a free Linegist
   sample need no card; the report ends with a Console sign-up and the Pro
   upgrade.
5. **Search.** One page per problem, not per product: "check security headers
   of a website", "find anomalies in logs", "block PII in LLM prompts",
   "public S3 bucket check". Each page links to the free tool.
6. **Direct outreach (NeuraWall, Prism Business, AUREX Business).** 20
   personal emails a week to named prospects, each tied to something specific
   about them. No bought lists.
7. **Paid ads: not yet.** Only after one channel converts, with a test budget
   capped at what one month of revenue pays for.

## 4. Launch calendar

| When         | What                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| 18 to 23 Dec | Merge `/proof`. Check every checkout in live Stripe (sibling thread). Set up a simple funnel: visits, sign-ups, first scan, checkout. |
| 27 to 31 Dec | Write the three posts: Linegist benchmark, Gateway DLP benchmark, NeuraWall evasion report. Prepare Show HN and Reddit posts.         |
| 1 Jan        | Launch: site, proof page, posts. Announce on LinkedIn and GitHub profile.                                                             |
| 5 to 9 Jan   | Show HN (Vigilo or Gateway). Reply to every comment the same day.                                                                     |
| 12 to 31 Jan | One post a week. 20 outreach emails a week. Weekly review of the funnel numbers in section 6.                                         |
| February     | Add the CodeReviewer review-quality benchmark, then market CodeReviewer on the GitHub Marketplace with it.                            |

## 5. Financial plan

### 5.1 Price list (from `plans.ts`, USD per month)

| Product      | Free            | Entry                         | Mid           | Top self-serve            |
| ------------ | --------------- | ----------------------------- | ------------- | ------------------------- |
| Linegist     | 20 scans        | Starter $9                    | Pro $29       | Business $79, Scale $249  |
| CSPM         | 10 scans        | Starter $19                   | Pro $49       | Business $149, Scale $399 |
| Gateway      | 100 calls       | Starter $19                   | Pro $59       | Business $199, Scale $599 |
| Vigilo       | 3 scans         | Pro $29 (300 on-demand scans) |               |                           |
| CodeReviewer | 20 reviews      | Pro $39                       | Team $149     |                           |
| Prism        | 5 users         | Pro $49                       | Business $199 |                           |
| AUREX        | 5 questions/day | Pro $29                       | Business $99  |                           |
| NeuraWall    | 1 node          | Pro $149                      | Business $499 | Enterprise from $3,000    |

Yearly billing saves up to 20%.

### 5.2 Unit economics per paid plan

Payment cost per charge, **assumption to verify** on stripe.com/pl/pricing
for this account: about 1.5% + PLN 1 for standard EEA cards, about 3.25% +
PLN 1 for cards from outside the EEA, plus 0.7% for Stripe Billing on
subscriptions. As a planning rule use **5% of revenue** for all payment
costs, currency conversion included.

Variable cost per customer that is not payment: model calls (Gateway,
CodeReviewer, NeuraWall triage, AUREX with a model) and compute. Most paid
tiers have a finite quota (`plans.ts`), which caps cost per customer. Before
launch, check for each such plan that a customer using the whole quota costs
no more than 35% of the tier price in total variable cost: model calls,
compute and payment together. That keeps gross margin at 65% or more even
for the heaviest user.

Model cost per operation, from the code and Anthropic's list prices
(December 2026): a request through this repository's relay (Console Growth
and the legacy, no longer routed Gateway app) on Claude Haiku 5.5 about
$0.0003 (up to $0.004 at the input and output caps), a CodeReviewer review on
Claude Sonnet 5.5 about $0.08 (up to about $1.55 for a diff at the size
limit), an AUREX question on Claude Haiku 5.5 about $0.01, a Vigilo scan about
$0.01-0.02. The customer-facing Gateway is the standalone product
(xsmartbartx/Secure_AI_API_Gateway): its default model, output cap and input
cap are set there, not by this relay, so check them before counting on these
figures. Prism and NeuraWall Community and Pro run on the customer's own
servers and keys. NeuraWall Business and Enterprise include Claude calls that
NEXORA pays for (placeholder budgets of 3,000 and 15,000 calls a month on
Claude Opus 5, an estimated $0.10 a call). Vigilo Pro has a fair-use ceiling
of 300 on-demand scans a month. Check these against real usage after the
first month: CodeReviewer stores each review's token counts.

### 5.3 Revenue scenarios for 2027

These are scenarios, not forecasts. They exist to show what has to be true.

Assumptions (all to be replaced with real numbers after one month):

- Average revenue per paying organisation (ARPA): **$45 per month**, between
  the $29 and $59 entry plans most buyers will pick.
- Free to paid conversion: **2%** of organisations that run a first scan or
  review in a month.
- Monthly churn of paying organisations: **5%**.
- Payment costs 5%, model and compute 20% of revenue, so gross margin 75%.

| Scenario | New activated free orgs / month | New paying orgs / month | Paying orgs after 12 months | MRR after 12 months | Gross profit / month |
| -------- | ------------------------------- | ----------------------- | --------------------------- | ------------------- | -------------------- |
| Slow     | 150                             | 3                       | about 28                    | about $1,260        | about $945           |
| Base     | 500                             | 10                      | about 92                    | about $4,140        | about $3,105         |
| Strong   | 1,500                           | 30                      | about 276                   | about $12,420       | about $9,315         |

Paying orgs after 12 months = new per month × (1 − 0.95¹²) / 0.05 ≈ new per
month × 9.2. One NeuraWall Enterprise contract ($3,000+ per month) is worth
more than the whole Slow scenario, so outreach for it is worth the time
even at a low hit rate.

### 5.4 Fixed costs and break-even

Fill this in from the real invoices: Oracle Cloud instance, domain and DNS,
Clerk, email sending, off-site backup storage, model API base usage, any
paid tools. Break-even paying organisations = monthly fixed cost ÷ (ARPA ×
gross margin) = fixed cost ÷ $33.75. Example: at $300 a month of fixed costs,
break-even is 9 paying organisations.

### 5.5 What to measure every Monday

1. Visits to `/`, `/proof` and `/pricing`.
2. New organisations, and how many ran a first scan, review or call
   (activation).
3. Checkouts started and completed, per product and plan (Stripe).
4. MRR, new MRR, churned MRR (Stripe Billing).
5. Model and compute cost per paying organisation, top 5 by cost.

Change the plan when a number says so: if `/proof` visitors convert better
than `/pricing` visitors, put proof on every product page; if one product
brings most of the paying organisations, put the next month's effort there.

## 6. Risks

- **Beta label.** Every product is in beta, with no SLA and no independent
  audit. Say so, as the site does; buyers who need certification are not the
  first segment.
- **Single region, single server.** A long outage during launch week would
  cost more than any campaign brings in. Keep `status.onenexora.com` honest.
- **Card payments only, self-serve.** Larger buyers want invoices and
  contracts; route them to email until there is a sales process.
- **Proof goes stale.** Re-run the external benchmarks after each release
  (`docs/growth/product-proof.md`); the in-repo ones are enforced by tests.
