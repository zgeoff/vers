---
name: verify
description:
  'Uses the vers web game the way a player would with `bun verify`, and records the verdict that
  says what you checked. Load it before you check a change in the running game, drive a feature, or
  put the verdicts in a PR.'
metadata:
  wringer-template: 'sha256:59f6e4e13a21'
  wringer-command: bun verify
---

# Verify vers

Use `bun verify` to start the app, drive what your change touches the way a user would, and record a
verdict of what you checked. Publish the report to the PR, and hand back its link and each feature
you could not check.

## Key rules

- [Check a change](#check-a-change): drive what your change touches, `done`, then publish.
- [What counts as proof](#what-counts-as-proof): the user's path, with trigger and end state.
- [Drive this app](#drive-this-app): this repo's conventions and baseline.
- [Write a map](#write-a-map): four sections, and one line for each sub-feature.
- [Keep the map true](#keep-the-map-true): fix a wrong map in the same PR, assert no exact output,
  and follow the item you created.
- [Targets](#targets): a launch target, unless your task names another.
- [Commands](#commands): `--help` before you guess a flag.

## References

- [Features](references/features.md): to find the feature your change touches, by area.
- [When it goes wrong](references/when-it-goes-wrong.md): when a command fails, a feature misbehaves
  or `done` warns, and what to write in a verdict.
- [Exit codes](references/exit-codes.md): what to do for a failed command's `error.code`.
- [The envelope](references/envelope.md): to read a command's output, or print it in one line.
- [Edit the skill](references/edit-the-skill.md): before you edit this skill, a map or the registry.

## Check a change

A feature file is a map, with no steps to run in order. Decide what your change needs checked, and
drive that. When anything goes wrong, read [When it goes wrong](references/when-it-goes-wrong.md).

1. In [Features](references/features.md), find each feature your change touches or your task names,
   and read its map.
2. Start the target your task names, or the first launch target in [Targets](#targets). Run
   `bun verify doctor`. Expect: `data.passed: true`.
3. Take one feature at a time. Run `bun verify use --feature <feature>`, then drive each path your
   change can affect with the map's "How to drive it", and open each file in `evidence`.
4. Before the next feature, run
   `bun verify done --checked '<what you did, and what you then saw, in 1,000 characters or fewer>'`.
   Expect: `ok: true`, and no `warnings`.
5. Run `bun verify report --human`. Expect: a tick for each feature. Stop the run with `down`, or
   with `detach` for an attached app, so the run's processes free their memory before the push's git
   hook. Push, open the PR, and run `bun verify publish`. Expect: `ok: true`. Publish again after
   each later commit.

## What counts as proof

Keep these rules in every check. A verdict is your claim that you kept them.

- Drive the path a user takes. Use a query command only to read the state of what you drove, before
  and after it.
- Run `use --feature` before you drive a feature, so its commands count towards its verdict.
- Run `doctor` before you drive: a check of a stale app proves nothing.
- Cover each way in, and the success, cancel, error, empty and reload paths the change can affect.
- Check an effect beyond the page, such as a stored row, a log line or a response.
- Show the trigger and the end state together, in `--checked` and its evidence.
- Count a stub or a fake only where the real outside system would stand, never in place of the app's
  own code, storage or path under test.
- When a path can't be reached, name it in `done` with what blocks it, and drive the closest path
  that can.

## Drive this app

These hold for every feature, so keep them here and out of each map.

<!-- repo: conventions -->

- Each `bun verify up` starts an empty database and a signed-out browser. Drive the
  [landing page](references/feature-landing-page.md) first, while no one is signed in. Then sign up,
  as the [signup map](references/feature-signup.md) says, and play every other feature as that
  account.
- Name the account `wv-<name>@qa.versidle.com`, with a name of 3 to 6 lowercase letters, such as
  `wv-heron@qa.versidle.com`. The game's state hook answers only for the `qa.versidle.com` domain,
  and `remove-account` removes only `wv-` accounts. An avatar name takes letters only, such as
  `Wvheron`, and is unique across the database.
- Find a page element by its role and accessible name, by `--label`, or by `--text` it shows. A
  hidden checkbox, such as "Agree to terms", ticks with `browser check --label`.
- A form refuses a send within 1.5 s of its page loading, and shows "Something went wrong". Click
  its button again.
- A click returns before the page moves, so its `data.url` can name the old page. Wait for the next
  page with `browser snapshot --until-url` or `--until-text`, never for a fixed time.
- The world map is a canvas, which `browser click` can't reach. Open a node with
  `action navigate-route`.
- The game screens Respite, Stash and Codex, and most of the avatar sheet, show placeholders with no
  data behind them. The Market is behind the `market` flag, which the local stack leaves off.
- Logging out, and the takeover in [device-takeover](references/feature-device-takeover.md), sign
  the browser out. Log back in on `/login` before you drive the next feature.

<!-- /repo -->

## Write a map

Write each map in this shape, and keep it about this short:

```markdown
# <feature>

<What the feature does for a user, in a sentence or two.>

## Sub-features

- <name>: <what exists, as a user sees it>
- <name>: <what exists>. Can't be driven: <what blocks it>.

## How a user reaches it

- <each way in, such as a page and the button to press>

## How to drive it

<The commands that drive it, in a `wringer` block, and what each one is for.>

## Gotchas

- <what misleads an agent that drives this feature>
```

## Keep the map true

- When a map disagrees with the app, or your change adds or changes behaviour, fix the map in the
  same pull request.
- Keep a map at the level of behaviour, and short enough to drive without reading the source. Split
  a file when one of its sections needs its own preconditions.
- When a feature needs another feature's setup, such as connecting an account, link that feature's
  map instead of copying its steps.
- Name what exists and what a user sees. Never assert an exact output, such as an exit code, a
  payload or a message's full text. Never use a command flag that fails on a mismatch, such as
  `--count`. Nothing checks a value in a map, so a map that asserts one is a test nobody runs. Put
  that check in the repo's tests.
- To show a write happened, find the item your check created, and show its state before and after
  the trigger. Never compare a count with a baseline, because another check's write changes the
  count too.
- Mark each path the repo's commands can't drive with what blocks it, so the next agent names that
  path in `--not-reached` and drives the closest one.

## Targets

`up` starts a launch target's app from your worktree, and `down` stops it. `attach` connects to an
app that runs elsewhere and never holds your edits, and `detach` leaves it running. `use --target`
picks the target for later commands.

<!-- repo: targets -->

| Target  | Start with                                               | Access     | Notes                                                                                    |
| ------- | -------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------- |
| `local` | `bun verify use --target local`, then `bun verify up`    | read-write | Starts Postgres in Docker, the services, the web server and an email stub. Needs Docker. |
| `prod`  | `bun verify use --target prod`, then `bun verify attach` | read-only  | The deployed game at versidle.com. Drive only the landing page there.                    |

Before the first run on either target, install Chromium with `bun run verify:install-browser`. On
`prod`, `doctor`'s `served-build` check fails while main holds web app changes that versidle.com
doesn't serve yet. Wait for the `Main` workflow run of that merge, run `git fetch origin main`, and
run `doctor` again.

<!-- /repo -->

## Commands

Run `bun verify --help` for the commands, each marked `[read]` or `[write]`, and
`bun verify <command> --help` for a command's flags. A read-only target refuses each `[write]`
command but `publish`.

<!-- repo: commands -->

- `action read-email --to <address>` waits for the last email to that address, and prints its code,
  or the path of its link, such as a password reset's, for `browser goto`. When an older email to
  the address may still be the last, such as the welcome email before a reset, pass
  `--kind reset-password` or `--kind change-email`, and it waits for that kind.
- `action second-device-sign-in` signs in on a second browser and confirms the takeover itself.
  `--device second` points `navigate-route` and `read-game-state` at it, and `second-device-click`
  and `second-device-snapshot` drive it.
- `action read-game-state` reads the run worker's live run and its outbox, the run starts and saves
  that the server hasn't received yet.
- `action set-network --network offline` cuts the network for the page and its worker, and
  `--network online` brings it back.
- `action remove-account` deletes a `wv-` account with its avatars, runs and sessions, so you can
  sign up again with its name in the same run.
- `publish` uploads the evidence to the file host in `CLOUD_FILES_URL`. Run it in a subshell that
  reads the token from the 1Password reference in `CLOUD_FILES_TOKEN_REF`, so the token stays out of
  your shell:
  `(CLOUD_FILES_TOKEN="$(op read "$CLOUD_FILES_TOKEN_REF")" && export CLOUD_FILES_TOKEN && bun verify publish)`.
  When either variable is empty, run `bun verify publish --no-upload`, and say so in your reply.

<!-- /repo -->

<!-- repo: registry -->

The registry, `apps/web/src/test-utils/verify/create-verify-registry.ts`, declares the targets,
actions, doctor checks and features. CI runs `bun verify lint` on each PR.

<!-- /repo -->

**Reply:** the PR link that `bun verify publish` returned in `data.pr.url`, and each feature you
could not check, with the command that failed and its `error.code`, or what its map says and what
you saw.
