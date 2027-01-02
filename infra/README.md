# infra

The vers-infra Pulumi program declares Cloudflare DNS for `versidle.com`, the Axiom observability
backend (datasets, API tokens, monitors, notifiers, dashboards), the Neon project layer (project,
branches, compute endpoints, the `mcp_ro` role), and the zgeoff/vers GitHub repo configuration
(labels, rulesets, the production environment, Actions variables). Pulumi state is held in
Cloudflare R2. Credentials resolve from 1Password at run time, so nothing sensitive lives on disk.
Read this file before you change or deploy the program.

- `index.ts` — the Cloudflare DNS records for `versidle.com`.
- `axiom.ts` — the Axiom resource set.
- `neon.ts` — the Neon layer.
- `github.ts` — the zgeoff/vers repo configuration.
- `sdks/axiom/`, `sdks/neon/` — committed TypeScript SDKs generated from the bridged Terraform
  providers.
- `Pulumi.yaml`, `Pulumi.prod.yaml` — project and `prod` stack config.
- `.env` — `op://` references resolved by `op run`; `.env.example` is the copyable full set. Keep
  every value in it an `op://` reference, so no secret lands on disk.

To change the program, open a pull request, follow the
[infra runbook](../docs/runbooks/infra.md#preview-a-change-before-you-merge) to preview the change
locally, and merge. When a merge to `main` changes this program, the `infra` job of the `Main`
workflow applies it with no stop. `neon.ts` protects the live database with `protect: true`, so
Pulumi refuses a plan that deletes it. The owner approves a change to that file on its pull request.

Read the [infra runbook](../docs/runbooks/infra.md) for the prerequisites, recovery from a failed
apply and the weekly drift check. Run an apply yourself only to follow a step in that runbook or in
[provisioning](../docs/runbooks/provisioning.md). Use the command in
[Apply by hand](../docs/runbooks/infra.md#apply-by-hand), because it sets the state backend.
