# infra

The vers-infra Pulumi program declares Cloudflare DNS for `versidle.com`, the Axiom observability
backend (datasets, API tokens, monitors, notifiers, dashboards), the Neon project layer (project,
branches, compute endpoints, roles), and the zgeoff/vers GitHub repo configuration (labels,
rulesets, the production environment, Actions variables). Pulumi state is held in Cloudflare R2.
Credentials resolve from 1Password at run time, so nothing sensitive lives on disk. Read this file
before you change or deploy the program.

- `index.ts` — the Cloudflare DNS records for `versidle.com`.
- `axiom.ts` — the Axiom resource set.
- `neon.ts` — the Neon layer.
- `github.ts` — the zgeoff/vers repo configuration.
- `sdks/axiom/`, `sdks/neon/` — committed TypeScript SDKs generated from the bridged Terraform
  providers.
- `Pulumi.yaml`, `Pulumi.prod.yaml` — project and `prod` stack config.
- `.env` — `op://` references resolved by `op run`; `.env.example` is the copyable full set. Keep
  every value in it an `op://` reference, so no secret lands on disk.

`neon.ts` protects the live database with `protect: true`, so Pulumi refuses a plan that deletes it.
The owner approves a change to that file on its pull request.

To change the program, open a pull request, preview the change locally as the infra runbook shows,
and merge. When a merge to `main` changes this program, the `infra` job of the `Main` workflow
applies it. Read the [infra runbook](../docs/runbooks/infra.md) for what stays outside code in each
resource set, the prerequisites, the one-time setup, and the commands you run by hand. Run
`bun run up` yourself only when a step in that runbook or in
[provisioning](../docs/runbooks/provisioning.md) sends you to
[Apply by hand](../docs/runbooks/infra.md#apply-by-hand), and follow that section:

```sh
bun run preview   # op run --env-file=.env -- pulumi preview
bun run up        # op run --env-file=.env -- pulumi up
```

For the apply job and the weekly drift check, see [Infra deploys](../docs/runbooks/infra.md).
