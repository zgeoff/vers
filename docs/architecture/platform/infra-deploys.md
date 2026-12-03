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
  push["push to main, every test passed"] --> change{"program changed since the last passed run?"}
  change -- no --> none["nothing to apply"]
  change -- yes --> drift["drift check: preview the last passed run's commit"]
  drift --> plan["preview the tested commit as JSON"]
  plan --> guard{"guard"}
  guard -- passes --> up["pulumi up --refresh"]
  up --> after["preview the tested commit again"]
  guard -- holds --> held["run ends green, Discord alert"]
```

The `infra` job is a release job of `Main`: it runs only on a push to `main`, in the `release`
environment, after every test job passed. It first reads the commit that the newest passed push run
of `Main` tested, which is the last commit whose infra the release covered, and lists the files
changed since it. The job applies nothing when no file the program reads changed, or when the tested
commit is that commit or an older one, as in a rerun of an old run, because an older program would
revert what a newer run applied. With no passed run to compare with, it compares with the commit
before the push.

When the program changed, the drift check previews the last passed run's commit with
`--expect-no-changes`. A change there is drift: a console edit, or an earlier push whose plan the
guard held. The job then previews the tested commit as JSON, and the guard holds that plan when:

- a step does anything but create, update, read or refresh a resource, because a delete or a replace
  can destroy what the resource holds;
- the drift check found a change.

When the guard passes the plan, the job runs `pulumi up --refresh`. A last preview with
`--expect-no-changes` fails the job when the stack still differs from the commit.

A held plan stays unapplied, and its run ends green with a Discord alert from the `alert-infra` job.
A person applies it from a clean checkout of `main`, as the runbook shows. A later push holds too
while the last passed run's commit differs from the live stack, such as while the held change stays
unapplied. A push that reverts the held change holds as well, and the push after the revert can
pass, because the revert's commit matches the live stack.

A Pulumi command retries up to three times when the download of a bridged provider fails, because
Pulumi gives up on that download after one attempt and fails the whole command.

## The preview on a pull request

The `preview` job of `infra-drift` runs on each pull request that changes a file the program reads.
It previews the pull request's own change, which fails the job only when the change itself can't
preview. It first previews `main` with `--expect-no-changes`. A change there is drift that the pull
request did not cause, so the job never fails on it: it writes a note on the pull request's checks
and the job summary shows both previews. The `preview` job is an advisory check: the ruleset in
`infra/github.ts` leaves it out of the required checks.

The same job runs weekly on `main` with `--expect-no-changes`, and fails on drift, because drift
from a console arrives with no commit.

## One job at a time

The `infra` job and the `preview` job share the `infra-prod` concurrency group, so they run one at a
time, and the group keeps every waiting run. A preview takes no lock on the stack's state, so a
preview beside an apply would read a half-applied stack. The `infra` job never cancels, because a
cut-off apply leaves the stack half changed and leaves Pulumi's lock in the state.
