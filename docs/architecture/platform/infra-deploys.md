# Infra deploys

Pulumi runs on the production stack of the `infra/` program from two GitHub Actions workflows, with
the secrets in the `vers-ci` 1Password vault: the `infra` release job of `Main` applies each merge,
and `infra-drift` previews. Drift is a difference between the live resources and the program on
`main`, such as a setting that a person changed in a provider's console. Both read the same files:
`infra/`, their own scripts, and the root `package.json` and `bun.lock`, which pin the program's
Pulumi packages. A person answers drift and every plan that the guard holds, with the steps in the
[infra runbook](../../runbooks/infra.md#answer-a-held-apply).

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

A Pulumi command retries up to three times when Pulumi or a provider plugin fails in a way that a
second run can clear: the download of a bridged provider, which Pulumi abandons after one attempt, a
provider that cannot load, a Go panic or a plugin that exits. A drift preview, a failed program and
a guard hold never retry. The cause of the failures in the preview runs of `infra-drift` was the
download of the Neon and Axiom providers from github.com, which failed after one attempt.

## The preview on a pull request

The `preview` job of `infra-drift` runs on each pull request that changes a file the program reads.
It previews the pull request's own change, which fails the job only when the change itself can't
preview. It first previews `main` with `--expect-no-changes`. A change there is drift that the pull
request did not cause, so the job never fails on it: it writes a note on the pull request's checks
and the job summary shows both previews. A crash, a provider that would not load, or a failed
checkout or install of `main` is not drift: the job writes a warning that `main` was not checked,
and still previews the pull request's change.

The pull request's run executes the pull request's own program, so it reads no production
credential. It runs in the `infra-preview` environment, whose `OP_PREVIEW_SERVICE_ACCOUNT_TOKEN` is
a token that reads the stack's state and the providers and writes nothing. Its name differs from the
production token's on purpose: an environment without a secret of the name a job reads falls back to
a repository secret of that name, so the preview reads a name that no repository secret holds. The
weekly `drift` job and the `infra` job run in the `release` environment, which admits `main` alone.
No repository secret holds either token. `find-workflow-faults` fails when the preview reads a
secret that a release job reads. The `preview` job is an advisory check: the ruleset in
`infra/github.ts` leaves it out of the required checks.

The `drift` job runs weekly on `main` with `--expect-no-changes`, and fails on drift, because drift
from a console arrives with no commit.

## One job at a time

The `infra` job and the `preview` job share the `infra-prod` concurrency group, so they run one at a
time, and the group keeps every waiting run. A preview takes no lock on the stack's state, so a
preview beside an apply would read a half-applied stack. The `infra` job never cancels, because a
cut-off apply leaves the stack half changed and leaves Pulumi's lock in the state.
