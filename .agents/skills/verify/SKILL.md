---
name: verify
description:
  'Uses the vers web game the way a player would with `bun verify`, and records the verdict that
  says what you checked. Load it before you check a change in the running game, drive a feature, or
  put the verdicts in a PR.'
metadata:
  wringer-template: 'sha256:e167803bf7f2'
  wringer-command: bun verify
---

# Verify vers

Use `bun verify` to start the app, drive what your change touches the way a user would, and record a
verdict of what you checked. Publish the report to the PR, and hand back its link and each feature
you could not check.

## Key rules

- [Check a change](#check-a-change): drive what your change touches, `done`, then publish.
- [What counts as proof](#what-counts-as-proof): the user's path, with trigger and end state.
- [Drive this app](#drive-this-app): this repo's targets, conventions and baseline.

## References

- [Features](references/features.md): to find the feature your change touches, by area.
- [Edit the skill](references/edit-the-skill.md): before you write or fix a map, or edit this skill
  or the registry.
- [When it goes wrong](references/when-it-goes-wrong.md): when a command fails, a feature misbehaves
  or `done` warns, and what to write in a verdict.
- [Exit codes](references/exit-codes.md): what to do for a failed command's `error.code`.
- [The envelope](references/envelope.md): to read a command's output, or print it in one line.

## Check a change

A feature file is a map, with no steps to run in order. Decide what your change needs checked, and
drive that. Run `bun verify --help` for the commands, and `bun verify <command> --help` for a
command's flags, before you guess one. When anything goes wrong, read
[When it goes wrong](references/when-it-goes-wrong.md).

1. In [Features](references/features.md), find each feature your change touches or your task names,
   and read its map.
2. Start the target your task names, or the first launch target in
   [Drive this app](#drive-this-app). `up` starts a launch target's app from your worktree. `attach`
   connects to an app that runs elsewhere, which never holds your edits. Run `bun verify doctor`.
   Expect: `data.passed: true`.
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

These hold for every feature, so keep them here and out of each map. The help marks each command
`[read]` or `[write]`, and a read-only target refuses each `[write]` command but `publish`.

<!-- repo: conventions -->

- To check [workshop fights](references/feature-workshop-fights.md), run
  `bun verify use --target workshop`, then start the run with `bun verify attach`. On this target,
  `attach` connects to nothing, and `bun verify exec` runs the workshop CLI from your worktree with
  your edits. You need no browser, service or secret. End the run with `bun verify detach`. Never
  publish game content during a check. `bun verify publish` puts the verdict in the PR, and leaves
  this target's evidence files on your machine.
- Check a web change on `local`. Run `bun verify use --target local`, then `bun verify up` to start
  the five services, the web server and an email stub. The game is at `/play`.
- When your change touches a screen that the desktop app shares with the site, check it on `local`.
  When it touches the app's window, its start or its update, run the window's tests, as in
  [project-testing](../project-testing/SKILL.md#the-games-page-and-the-desktop-app). No target opens
  the window, so look at the pictures that the tests take.
- `prod` is the deployed game at versidle.com, and it is read-only. Run
  `bun verify use --target prod`, then `bun verify attach`, and drive only the landing page there.
  Its `doctor` check `served-build` fails while main holds web app changes that versidle.com doesn't
  serve yet. Wait for the `Main` workflow run of that merge, run `git fetch origin main`, and run
  `doctor` again.
- `live` is the same site, and you can click there. After a release that changes the game, play
  `/play` there on the one test account that keeps its save on the site:
  1. Run `bun verify use --target live`, then `bun verify attach`. Wait for the release as on
     `prod`, and run `doctor`.
  2. Sign in with this command, which keeps the password out of the run's files:
     `(VERS_TEST_ACCOUNT_PASSWORD="$(op read 'op://vers/live-test-account/password')" && export VERS_TEST_ACCOUNT_PASSWORD && bun verify action sign-in)`
  3. Check that the XP, gold and items from the last visit are still there. A release that raises
     `PLAY_FORMAT` wipes every avatar, so make a new one after it.
  4. Play what the release changed. Then run `bun verify detach`, and report what you did and what
     felt wrong.
- On `live`, keep to that account, and never delete its avatar, because the next agent checks its
  save. `query-file`, `read-email` and the second device work on `local` alone. To see what the game
  stored on `live`, reload the avatar and stash screens.
- Before the first run on `local`, `live` or `prod`, install Chromium with
  `bun run verify:install-browser`.
- Each `bun verify up` starts with empty files and a signed-out browser. Drive the
  [landing page](references/feature-landing-page.md) and completely offline play, in the
  [roster map](references/feature-avatar-roster.md), first, while no one is signed in. Then sign up,
  as in the [signup map](references/feature-signup.md), and play every other feature as that
  account.
- Name the account `wv-<name>@qa.versidle.com`, with a name of 3 to 6 lowercase letters, such as
  `wv-heron@qa.versidle.com`. An avatar name takes 3 to 16 letters and nothing else, such as
  `Wvheron`.
- Read what the game stored with `action query-file`, which opens one service's SQLite file to read.
  List its tables with `select name from sqlite_master where type = 'table'`.
- Find a page element by its role and accessible name, by `--label`, or by `--text` it shows. Tick a
  hidden checkbox, such as "Remember me", with `browser check --label`.
- A form refuses a send within 1.5 s of its page loading, and shows "Something went wrong". Click
  its button again.
- A click returns before the page moves, so its `data.url` can name the old page. Wait for the next
  page with `browser snapshot --until-url` or `--until-text`, never for a fixed time.
- The map is a canvas, which `browser click` can't reach. Open a node by its path, such as
  `/play/explore/node/0_0`.
- A dialog, such as "Welcome back", covers the page after a load, and a click behind it times out.
  Click its `Close` button first.
- The game screens Respite and Codex, and the avatar screen's Azimuth panel and Passive Tree tab,
  show placeholders with no data behind them.
- Logging out and [device-takeover](references/feature-device-takeover.md) sign the browser out.
  Before you drive the next feature, load `/play`, press "Sign in" and log in.
- On web targets, `publish` uploads evidence to the file host in `CLOUD_FILES_URL`. Run the command
  below to read the token from the 1Password reference in `CLOUD_FILES_TOKEN_REF` and keep the token
  in a subshell.
  `(CLOUD_FILES_TOKEN="$(op read "$CLOUD_FILES_TOKEN_REF")" && export CLOUD_FILES_TOKEN && bun verify publish)`.
  When either variable is empty, run `bun verify publish --no-upload`, and say so in your reply.

<!-- /repo -->

**Reply:** the PR link that `bun verify publish` returned in `data.pr.url`, and each feature you
could not check, with the command that failed and its `error.code`, or what its map says and what
you saw.
