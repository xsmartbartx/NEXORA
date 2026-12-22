# Revenue, retention and campaign attribution

**Console → Admin → Revenue** (staff only) shows NEXORA's own revenue, read live from Stripe. Nothing
is stored: the numbers are computed on each visit by `packages/admin/src/control-center/revenue.ts`.

- **Customer:** one Stripe customer with a subscription that costs something. Trials, free plans, 100%
  coupons and checkouts that were never paid do not count.
- **By month:** customers who paid for the first time, came back, or stopped; how many were paying at the
  end of the month; and USD invoices paid in it, before refunds and Stripe's fees.
- **Retention:** of the customers who first paid in a month, the share still paying at the end of that
  month and of each complete month after it.
- **By campaign:** the customer's whole current MRR goes to the campaign their account was created from.
- The Stripe account is shared, so personal Vigilo and standalone NeuraWall subscriptions are included.

CAC and ROAS are not shown: Growth does not record what a campaign really cost, only its budget.

## Links that are counted

Any link to `onenexora.com`, Console or Account can name a campaign:

```
https://onenexora.com/pricing?utm_source=linkedin&utm_medium=social&utm_campaign=launch-january
```

**Console → Growth → Campaigns** gives ready-made links: add a landing page to a campaign and copy the
link for the channel. A campaign's `utm_campaign` label is made from its name when it is created and
never changes, so renaming the campaign does not break links that are already shared.

Values may have letters, digits, spaces and `. _ + -`, up to 100 characters. Use the same spelling
everywhere; case does not matter.

1. The website adds the parameters to its links to Console and Account. It keeps them in the page's
   memory only, so they do not survive a reload or a later visit.
2. Account's sign-up saves them on the new user (Clerk `unsafeMetadata.campaign`).
3. Console copies them to the Stripe subscription's metadata at checkout.

There is no cookie, so nothing here needs a consent banner. The price is that some sign-ups from a
campaign appear under "No campaign". An existing account is never moved to a newer campaign.
