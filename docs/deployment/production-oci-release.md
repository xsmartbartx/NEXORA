# NEXORA production deployment — OCI

## Deployment path

Production runs on the shared Oracle Cloud Infrastructure host. The supported
deployment entrypoint is `infrastructure/deployment/deploy.sh`; the GitHub
Actions workflow `.github/workflows/deploy-nexora-production.yml` is a
manual wrapper around that host-side script.

The workflow deploys all ten NEXORA applications from the repository's
`main` branch. It does not deploy from feature branches or PR heads.

## Required GitHub Actions secrets

Configure these repository secrets under Settings → Secrets and variables
→ Actions:

- `OCI_HOST`: public DNS name or IP address of the production OCI VM.
- `OCI_SSH_PRIVATE_KEY`: private key for the `opc` deploy user. Do not put
  this key in the repository or a chat message.
- `OCI_KNOWN_HOSTS`: pre-verified SSH host-key line for that VM. Obtain and
  verify the fingerprint through a trusted OCI/server administration channel;
  do not generate trust by blindly accepting a first connection.

The workflow also targets the GitHub Environment named `production`. Add
required reviewers to that environment if deployment approval is desired.

## Execution

1. Merge the reviewed release changes into `main`.
2. Confirm the production secrets and the host's `/opt/nexora` checkout are
   configured.
3. Open Actions → Deploy NEXORA production (OCI), select branch `main`,
   check `confirm_production`, and run the workflow.
4. Review the workflow output and the service inventory printed by Docker
   Compose.

The workflow is manual by design; merging a PR does not automatically restart
production services.

## Migration and restart ordering

For NEXORA, `deploy.sh` builds the one-shot `db-migrate` image and the
requested app images serially, runs `db-migrate` to completion, and only then
restarts the application containers. A migration failure stops the deploy
before application containers are restarted. Serial builds reduce peak memory
pressure on the OCI VM.

## Operational boundary

This workflow does not provision OCI infrastructure, alter firewall rules,
change DNS, rotate secrets, or run Terraform. It requires the existing host,
Docker Compose stack, production environment file, and SSH configuration.
