# Rebuilding the platform from nothing

For the day the server, or the whole OCI account, is gone. Written from what exists in this
repository; **it has not been rehearsed end to end**, so the first rehearsal should record the real
times in the table at the bottom and correct anything that turned out wrong.

## What survives, and where

| thing                                                           | where it lives                                                      | survives losing the VM? | survives losing the OCI account? |
| --------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------- | -------------------------------- |
| code                                                            | GitHub (`NEXORA`, Vigilo, NeuraWall, CodeReviewer, Prism repos)     | yes                     | yes                              |
| nightly backup (5 Postgres dumps, NeuraWall, Prism data, MinIO) | host `/opt/backups/archives` (14 days)                              | no                      | no                               |
| off-site copy 1                                                 | OCI bucket `nexora-backups` (expires after `backup_retention_days`) | yes                     | **no**                           |
| off-site copy 2                                                 | other provider, encrypted (`offsite-copy.sh`)                       | yes                     | yes, needs the private GPG key   |
| secrets (`.env.prod`, Vigilo, NeuraWall, CodeReviewer, Prism)   | the host only                                                       | no                      | no                               |
| infrastructure definition                                       | `infrastructure/terraform`                                          | yes                     | yes                              |

**Secrets are the gap.** The environment files exist only on the host. Keep a copy of each in your
password manager; without them a restored database still cannot run the platform (Stripe, Clerk, webhook
secrets, the NeuraWall signing key inside its data volume backup). Prism has no generated secrets to keep:
its secret key is inside the Prism data archive, and its database password is generated anew when its stack
first starts on the new host. If `/opt/prism/.env` exists, keep a copy of it too (mode 600): it holds
Prism's overrides, such as the deployed `PRISM_VERSION` (without it a rebuild runs the compose file's
default version) and the license key if one was added.

## Steps

1. **Server.** `infrastructure/terraform`: for a new tenancy, `terraform apply` creates the network, the
   instance, the backup bucket with its expiry rule, and the dynamic group and policy that let the host
   write to it. The dynamic group matches the instance OCID, so it follows the new instance
   automatically; if you created an instance by hand, update that rule or uploads fail with a misleading
   `BucketNotFound`. That message is also what OCI says for any permission it denies: the policy gives the
   host only `OBJECT_CREATE` and `OBJECT_INSPECT`, so uploads must be single-part (`--no-multipart` in
   `backup-all.sh`); the OCI CLI switches to multipart above about 128 MiB, which stopped the off-site
   copies from 21 to 25 October 2026. A1 capacity in Frankfurt can be unavailable: retry another availability domain, or
   use the Hetzner fallback below.
2. **Packages on the host** (not yet scripted): Docker with the compose plugin, git, `nodejs:22`
   (`dnf module enable nodejs:22 && dnf install nodejs`, needed by the worker), the OCI CLI, `gpg`,
   `rclone`. Create `/opt/nexora` (owned by `opc`), `/opt/backups`, `/opt/vigilo`, `/opt/neurawall`, `/opt/gateway`,
   `/opt/prism`, `/home/opc/codereviewer`, `/home/opc/linegist` (AI_Cloud_Log_Anomaly_Detection_System) and
   `/home/opc/omniflow`, and clone the repositories into them (CodeReviewer also needs its server-only
   `docker-compose.override.yml`, which publishes no host ports). Vigilo's remote must point at the Vigilo repository, not NEXORA.
3. **Secrets.** Put the environment files back from the password manager (mode 600). Do not commit them.
4. **Data.** Fetch the newest archive:
   - from OCI: `oci os object get --auth instance_principal --bucket-name nexora-backups --name platform/<archive> --file <archive>`
   - or from the second copy: download the `.gpg` file, then `gpg --decrypt` it on **your own machine**
     with the private key (the host never had it), and copy the archive over.

   `infrastructure/deployment/restore-drill.sh` shows the exact restore of the NEXORA and CodeReviewer
   databases into throwaway containers and `restore-rehearsal.sh` does all four with timings (NeuraWall
   and CodeReviewer need a PostgreSQL 17 server, the others 16: a dump cannot be restored by an older major version); for production, start the stack's Postgres, then `pg_restore` each dump into
   its database (`nexora`, `vigilo`, `neurawall`, `codereviewer`, `prism`), and untar the NeuraWall data, Prism data and Vigilo MinIO
   volumes into their Docker volumes. Archives made before a product joined the nightly backup have no
   dump for it (CodeReviewer, Prism): restore the others, then start that product empty and restore it
   from its own backup if it has one (`prism restore <archive>` for a Prism backup).

5. **Start.** `infrastructure/deployment/deploy.sh nexora website account console api gateway docs developers status sentinel cspm`
   (it applies the database migrations first, as on every NEXORA deploy),
   then the Vigilo and NeuraWall stacks, `deploy.sh codereviewer`, `deploy.sh linegist`, `deploy.sh omniflow`,
   `deploy.sh prism` (after cloning `/opt/prism`; it needs no secrets file, see `docs/nexora.md` in the Prism
   repository), then `deploy.sh edge`.
6. **DNS.** Point the `A` records at the new public IP (lower the TTL beforehand if you know a move is
   coming). Caddy obtains certificates on its own once DNS resolves.
7. **Crons and jobs.** Install the crontab entries documented in `docs/ops/notification-hub.md`,
   `ops/worker/README.md`, the nightly `backup-all.sh` and `offsite-copy.sh`.
8. **Verify.** Public endpoints answer, `status.onenexora.com/api/backup` is 200 after the first backup,
   `node ops/worker/worker.mjs status` shows the jobs, and a Hub tick returns `"ran":true`.

## Moving to Hetzner Cloud instead

Images are built on the host, so they build on any arm64 or x86 Linux machine. The same steps apply
from step 2 with a Hetzner server in place of the OCI instance (an ARM `CAX31`, 8 vCPU and 16 GB, keeps
the arm64 images identical). Nothing in the application code is OCI-specific except the backup upload,
which uses OCI instance principals: on another provider use `offsite-copy.sh` (rclone) as the primary.

## Staying on OCI: what to watch

- The account is on Free Tier after the trial. Resources outside Always Free can be removed, and Oracle
  may reclaim idle Always Free instances (check its current thresholds). The host runs the whole A1
  allowance (4 OCPU, 24 GB), so there is no free headroom left; upgrading to Pay As You Go keeps
  Always Free resources free and removes the trial-expiry risk. It needs a payment card, which only you can add.
- Disk: build cache grows 1-4 GB per deploy; `deploy.sh` prunes it above 75% and a weekly cron does too.
  NeuraWall's `flows` table is capped by its 7-day retention (about 6 GB).
- Moving is justified by a customer SLA, an Oracle notice about the instance, a hard limit on RAM or
  disk, or the need for more than one node. None applies today.

## What is not independent yet

`status.onenexora.com` is served by this same host, so it goes down with it. The uptime workflow
(GitHub Actions) is external. A standalone status page on a separate small machine is still to be built.

## Rehearsal log

| date       | from                            | to                                                                        | time to a working platform                                                       | what broke                                                                                                                                                                                  |
| ---------- | ------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-10-28 | newest nightly archive (380 MB) | throwaway containers on the same host (data only, `restore-rehearsal.sh`) | databases: NEXORA 7 s, Vigilo 4 s, NeuraWall 432 s (4.6 M rows); whole run 446 s | my first attempt used Postgres 16 for NeuraWall and failed: its dump is from PostgreSQL 17, so each database needs its own major version. Not measured: server provisioning, packages, DNS. |
