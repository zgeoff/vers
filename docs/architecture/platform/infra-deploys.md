# Infra deploys

Two GitHub Actions workflows run Pulumi on the production stack of the `infra/` program, with the
secrets in the `vers-ci` 1Password vault: the `infra` release job of `Main` applies each merge, and
the weekly `infra-drift` job checks for drift. Drift is a difference between the live resources and
the program on `main`, such as a setting that a person changed in a provider's console. Both read
the same files: `infra/`, their own scripts, and the root `package.json` and `bun.lock`, which pin
the program's Pulumi packages. Answer drift and every plan that the guard holds with the steps in
the [infra runbook](../../runbooks/infra.md#answer-a-held-apply).

## The apply on merge

```mermaid
flowchart LR
  push["push to main, every test and the full-stack gate passed"] --> change{"program changed since the last applied commit?"}
  change -- no --> none["nothing to apply"]
  change -- yes --> drift["drift check: preview the last applied commit"]
  drift --> plan["preview the tested commit as JSON"]
  plan --> guard{"guard"}
  guard -- passes --> up["pulumi up --refresh"]
  up --> record["record the applied commit"]
  record --> after["preview the tested commit again"]
  guard -- holds --> held["run ends green, Discord alert"]
```

The `infra` job is a release job of `Main`: it runs only on a push to `main`, in the `release`
environment, after every test job and the full-stack gate passed, so a failed gate leaves the stack
as it was. It first reads the last applied commit, the newest commit that a successful deployment of
the `infra-prod` environment names, and lists the files changed since it. A passed run is no
baseline, because a held plan ends the run green and an apply can precede a failed deploy. The job
applies nothing when no file the program reads changed, or when the tested commit is that commit or
an older one, as in a rerun of an old run, because an older program would revert what a newer run
applied. With no apply recorded yet, every push plans, so a change that the guard held stays
pending.

The job records each apply right after `pulumi up` succeeds: it creates a deployment of the
`infra-prod` environment for the tested commit, with a success status, through the `deployments`
permission of its token. A held plan records nothing, so a later run still sees the held change in
the files changed since the last apply.

When the program changed, the drift check previews the last applied commit with
`--expect-no-changes`. A change there is drift: a console edit, or a person's apply by hand that no
deployment records. The job then previews the tested commit as JSON, and the guard holds that plan
when:

- a step does anything but create, update, read or refresh a resource, because a delete or a replace
  can destroy what the resource holds;
- the drift check found a change, or failed for any reason.

When the guard passes the plan, the job runs `pulumi up --refresh`. A last preview with
`--expect-no-changes` fails the job when the stack still differs from the commit.

A held plan stays unapplied, and its run ends green with a Discord alert from the `alert-infra` job.
A person applies it from a clean checkout of `main` and records the apply, as the runbook shows. A
later push that changes the program previews against the last applied commit, so the held change
shows in its plan again, and the guard holds it again for the same reason. After a person records an
apply by hand, the next push previews against that commit.

A Pulumi command retries up to three times when Pulumi or a provider plugin fails and a second run
can clear the failure. These failures are the download of a bridged provider, which Pulumi abandons
after one attempt, a provider that cannot load, a Go panic and a plugin that exits. A preview that
finds drift, a program that fails and a guard hold never retry. Usually a retry clears a failed
download of the Neon and Axiom providers from github.com.

## Previews of a change

No pull request runs the program in CI. A pull request's run executes the pull request's own code,
and a preview needs the state bucket's keys, the stack's passphrase and the provider keys. With
them, the pull request's code could decrypt every secret the stack holds and call each provider with
full access. Preview an infra change locally before you merge it, as the
[infra runbook](../../runbooks/infra.md#preview-a-change-before-you-merge) shows. The guard on
`main` still holds each risky plan for a person.

The `drift` job of `infra-drift` runs weekly on `main` in the `release` environment, which admits
`main` alone. Drift from a console arrives with no commit, so the job previews with
`--expect-no-changes` and fails on drift. No repository secret holds the 1Password token that both
jobs read.

## One job at a time

The `infra` job and the weekly `drift` job share the `infra-prod` concurrency group, so they run one
at a time, and the group keeps every waiting run. A preview takes no lock on the stack's state, so a
preview beside an apply would read a half-applied stack. The `infra` job never cancels, because a
cut-off apply leaves the stack half changed and leaves Pulumi's lock in the state.
