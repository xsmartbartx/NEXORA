# Growth automation: scheduled reports, email, n8n and CRM

Console runs one background worker (`apps/console/src/lib/growth/worker.ts`). Every five minutes it
creates due reports, sends their emails, sends events to the automation webhook and applies report
retention. Everything it does is claimed in Postgres first, so a restart or a second Console process
neither loses work nor repeats it. `GROWTH_WORKER_INTERVAL_MINUTES=0` switches it off.

It publishes no content and emails no leads. Both still need a person's approval (ADR-0014).

## Scheduled reports

An organisation admin switches on weekly or monthly reports on **Growth → Reports**. A week is Monday
to Sunday and a month a calendar month, both in UTC. The report is the same immutable snapshot the form
makes. After an outage the latest period is reported, not every missed one.

Admins also choose how long reports are kept (for good by default). Snapshots still cannot be changed,
and can be deleted only by that retention or by closing the organisation: the database trigger requires
the transaction to say so (`set local nexora.growth_report_purge = 'on'`, migration 0020).

## Report emails

Off until both values are set in `infrastructure/docker/.env.prod`:

| Variable                | Value                                                                           |
| ----------------------- | ------------------------------------------------------------------------------- |
| `POSTMARK_SERVER_TOKEN` | Server API token of the Postmark server that sends NEXORA's transactional email |
| `GROWTH_EMAIL_FROM`     | Sender confirmed in Postmark, e.g. `NEXORA <reports@onenexora.com>`             |

Each member switches the emails on for themselves. No address is stored: the worker reads the verified
primary address from Clerk when sending, and only for someone who is still a member. A failed email is
tried six times over about five hours. `growth_report_deliveries` has each email's status.

## n8n and a CRM

One organisation's leads and reports can go to one webhook. Set all three values:

| Variable                | Value                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GROWTH_WEBHOOK_URL`    | The n8n **Production URL** of a Webhook node. HTTPS, or HTTP to a host on the same Docker network           |
| `GROWTH_WEBHOOK_TOKEN`  | A random value: `openssl rand -hex 32`                                                                      |
| `GROWTH_WEBHOOK_ORG_ID` | The Clerk organisation (`org_…`) whose events are sent. Other organisations' data never goes to the webhook |

For HubSpot there is a ready workflow for lead events, see below. Campaign and approval events go to the
same webhook for later automation; the HubSpot workflow ignores them and publishes no content. For
another CRM, in n8n: add a **Webhook** node (POST), set _Authentication_ to _Header Auth_ with the name
`Authorization` and the value `Bearer <GROWTH_WEBHOOK_TOKEN>`, and after it the CRM's node (Pipedrive,
Salesforce…) with "create or update contact", matched by email. Publish the workflow, then use **Growth →
Integrations → Send test event** and check that it says Delivered.

```json
{
  "id": "5b0c…",
  "event": "lead.created",
  "occurredAt": "2026-12-21T22:00:00.000Z",
  "organizationId": "org_…",
  "data": { "email": "…", "name": "…", "company": "…", "stage": "new", "consentStatus": "granted" }
}
```

Events are `lead.created`, `lead.updated` (stage, details or consent), `lead.deleted`,
`report.created`, `campaign.created`, `campaign.updated`, `campaign.status_changed`,
`content.approval_requested`, `content.approved` and `test`. `data` is the record as it is when sent.
A deleted lead has only its `id` left, so store that id with the contact in the CRM and delete the
contact when the event comes. Campaign events carry the campaign's details without landing URLs.
Approval events carry the approval id, the exact content version id, title, channel and who requested
and reviewed it, never the draft body; only the newest approval of the current version is sent.

The same `id` can arrive twice if an answer was lost, so match on it or on the email. An event is
tried five times over about two and a half hours, then waits for **Send again**. The Grafana alert
"Growth events not sent" fires when an event was given up on, or has been due for over 30 minutes.

`growth_workflow_runs` has the status of lead and report events, `growth_automation_outbox` that of
campaign and approval events, both without contact details or content. The second table is separate so
that an older Console worker cannot claim event types it does not know and discard them. When it is
introduced (migration 0024), deploy `api` and `console` together, `api` first: `api` deletes the data of
a closed organisation, and an older one would leave its rows in this table.

A workflow must not email a lead unless `consentStatus` is `granted` or `not_required`.

### HubSpot

`infrastructure/n8n/growth-leads-to-hubspot.json` keeps HubSpot contacts in step with Growth leads.

1. In HubSpot, open **Development → Keys → Service keys** and create a key with the scopes
   `crm.objects.contacts.read`, `crm.objects.contacts.write` and `crm.schemas.contacts.write`.
2. Start n8n (next section) or use one you already have, and import the file. Give the first node a
   **Header Auth** credential as described above, and the HubSpot nodes one **Bearer Auth** credential
   with the service key.
3. Run **Run once, before the first lead**. It adds five NEXORA fields to HubSpot contacts.
4. Publish the workflow, set the three `GROWTH_WEBHOOK_*` values and deploy Console:
   `deploy.sh nexora console`. Then **Growth → Integrations → Send test event** says Delivered.

What it does:

- **Lead added or changed:** finds the contact by the NEXORA lead id, then by email, and updates it. If
  there is none, adds one. A value that is empty in NEXORA never erases one in HubSpot.
- **Legal basis:** HubSpot can require one for every new contact. The workflow takes it from the
  lead's consent: `granted` becomes "Freely given consent from contact" and `not_required` becomes
  "Legitimate interest – prospect/lead". A lead with `denied` or `unknown` is not added to HubSpot; the
  event still counts as delivered, and the contact is added once the consent allows it.
- **Consent changed later:** on a contact the workflow added, the basis follows the consent. With
  `denied` or `unknown` the contact stays in HubSpot, with its history, and its basis becomes "Not
  applicable"; HubSpot refuses to empty a required one. The workflow manages only these three bases:
  "Freely given consent from contact", "Legitimate interest – prospect/lead" and "Not applicable".
  Any other basis somebody chose in HubSpot stays. If you choose one of the three by hand, "Not
  applicable" included, the next change of the lead overwrites it.
- **Lead deleted:** a contact the workflow added goes to HubSpot's recycle bin, from where it can be
  restored for a while. If the person asked for their data to be erased, also delete it permanently in
  HubSpot. A contact that was in HubSpot before stays, without its NEXORA fields.
- **HubSpot refuses or does not answer:** the workflow fails, so Console shows the event as not
  delivered and tries again.

n8n keeps a run's data, lead details included, only when the run fails. The workflow emails no one.
`NEXORA marketing consent` on the contact says whether HubSpot may.

Tested in n8n 2.50.17 against a stand-in for HubSpot's 2026-09 API, not against a real HubSpot account.

### n8n on the NEXORA server

`docker-compose.prod.yml` has an optional `n8n` service. A normal deploy does not start it, this does:

```bash
/opt/nexora/infrastructure/deployment/deploy.sh nexora n8n
```

It holds the CRM key, so it has no public address. Open it through an SSH tunnel from your own
computer, then go to <http://localhost:5678>. The first visit asks you to create the owner account,
so do that right after starting it.

```bash
ssh -L 5678:localhost:5678 opc@<server>
```

Console reaches it inside the Docker network: with the HubSpot workflow, `GROWTH_WEBHOOK_URL` is
`http://n8n:5678/webhook/nexora-growth`, the Production URL the editor shows.

The nightly backup does not include n8n. Everything in it can be made again: the workflow is in this
repository, and both credentials can be entered again. Leads stay in NEXORA, and events that n8n did
not take wait in Console for **Send again**.
