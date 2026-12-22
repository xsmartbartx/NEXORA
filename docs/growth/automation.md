# Growth automation: scheduled reports, email, n8n and CRM

Console runs one background worker (`apps/console/src/lib/growth/worker.ts`). Every five minutes it
creates due reports, sends their emails, sends events to the automation webhook and applies report
retention. Everything it does is claimed in Postgres first, so a restart or a second Console process
neither loses work nor repeats it. `GROWTH_WORKER_INTERVAL_MINUTES=0` switches it off.

It never publishes content or emails leads itself. It sends approval-request and post-approval metadata events to n8n, but does not send the content body or authorise an external publishing action. Any publisher must re-check the exact approved version immediately before dispatch.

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

For HubSpot there is a ready workflow, see below. For another CRM, in n8n: add a **Webhook** node
(POST), set _Authentication_ to _Header Auth_ with the name `Authorization` and the value
`Bearer <GROWTH_WEBHOOK_TOKEN>`, and after it the CRM's node (Pipedrive, Salesforce…) with "create or
update contact", matched by email. Publish the workflow, then use **Growth → Integrations → Send test
event** and check that it says Delivered.

```json
{
  "id": "5b0c…",
  "event": "lead.created",
  "occurredAt": "2026-12-21T22:00:00.000Z",
  "organizationId": "org_…",
  "data": { "email": "…", "name": "…", "company": "…", "stage": "new", "consentStatus": "granted" }
}
```

Events are `campaign.created`, `campaign.updated`, `campaign.status_changed`, `lead.created`, `lead.updated` (stage, details or consent), `lead.deleted`, `content.approval_requested`, `content.approved`, `report.created` and `test`. Campaign events include organisation-scoped campaign metadata. Approval events include the approval id, exact content-version id, title, channel and decision metadata, but never the draft body. They are emitted in the same database transaction as the approval request or human decision. At send time Console re-checks that the referenced approval is still valid for the latest version and that the item remains in the matching status; superseded or withdrawn content is cancelled. `data` is the record as it is when sent. A deleted lead has only its
`id` left, so store that id with the contact in the CRM and delete the contact when the event comes.
The same `id` can arrive twice if an answer was lost, so match on it or on the email. An event is
tried five times over about two and a half hours, then waits for **Send again**.
`growth_workflow_runs` has each event's status, without contact details.

A workflow must not email a lead unless `consentStatus` is `granted` or `not_required`.

### HubSpot

`infrastructure/n8n/growth-leads-to-hubspot.json` keeps HubSpot contacts in step with Growth leads.

1. In HubSpot, open **Development → Keys → Service keys** and create a key with the scopes
   `crm.objects.contacts.read`, `crm.objects.contacts.write` and `crm.schemas.contacts.write`.
2. In n8n, import the file. Give the first node a **Header Auth** credential as described above, and
   the HubSpot nodes one **Bearer Auth** credential with the service key.
3. Run **Run once, before the first lead**. It adds five NEXORA fields to HubSpot contacts.
4. Publish the workflow and put its Production URL in `GROWTH_WEBHOOK_URL`.

What it does:

- **Lead added or changed:** finds the contact by the NEXORA lead id, then by email, and updates it. If
  there is none, adds one. A value that is empty in NEXORA never erases one in HubSpot.
- **Lead deleted:** a contact the workflow added goes to HubSpot's recycle bin, from where it can be
  restored for a while. If the person asked for their data to be erased, also delete it permanently in
  HubSpot. A contact that was in HubSpot before stays, without its NEXORA fields.
- **HubSpot refuses or does not answer:** the workflow fails, so Console shows the event as not
  delivered and tries again.

n8n keeps a run's data, lead details included, only when the run fails. The workflow emails no one.
`NEXORA marketing consent` on the contact says whether HubSpot may.

Tested in n8n 2.50.17 against a stand-in for HubSpot's 2026-09 API, not against a real HubSpot account.
