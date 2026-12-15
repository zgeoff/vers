# Edit the skill

Read this before you write or fix a feature's map, or edit `SKILL.md` or the registry.

## Write a map

Give each feature a map in its own file, `references/feature-<name>.md`, in this shape, and keep it
about this short:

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

- Write a fact that holds for every feature, such as how to sign in or a fake clock, once, in the
  `conventions` block of `SKILL.md`.
- Write each line of a `wringer` block as one whole command, as an agent types it, or as a `#`
  comment. `bun verify lint` runs each line through the CLI's parser and the command's arguments,
  and fails a line with a pipe, a variable, a substitution or a placeholder such as `<id>`. Put a
  command that needs a placeholder in inline code in the prose.
- Leave every `bash` and `sh` block out of a feature file: `lint` fails one. Leave out `up`, `down`,
  `attach`, `detach`, `done` and `publish` too: the agent runs them around its check, as "Check a
  change" in `SKILL.md` says.
- Say in order how a user reaches something, and what the user then sees. Never write a run of
  commands with a result to check after each one: that run is a test, and it goes in the repo's
  tests. `lint` warns with check `script` on a `wringer` block of more than 8 lines, on a numbered
  list, and on a line with `--expect-data` and no wait flag such as `--wait-ms`. Read each warning,
  and keep what it names only when the map needs it.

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
  that check in the repo's tests. To wait for the state the next step needs, you may name that state
  in `--expect-data` beside a wait flag such as `--wait-ms`.
- To show a write happened, find the item your check created, and show its state before and after
  the trigger. Never compare a count with a baseline, because another check's write changes the
  count too.
- Mark each path the repo's commands can't drive with what blocks it, so the next agent names that
  path in `--not-reached` and drives the closest one.

## Edit the skill

- When your change adds a feature, add it to the registry with a name, a summary and an area, and
  write its map. The repo's `verify` script, in `package.json`, loads the registry. After you change
  `SKILL.md`, a feature file or the registry, run `bun verify lint`. Fix each failure it reports,
  and read each warning.
- After you change the registry, write `references/features.md` in the folder that holds `SKILL.md`,
  the `<skill folder>` below, with
  `bun verify features --markdown --get markdown > <skill folder>/references/features.md`. The file
  is the repo's own, and an upgrade keeps it. When `bun verify lint` fails with check
  `feature-table`, run the command again.
- Edit only these parts of `SKILL.md`. An upgrade of the template replaces every line of `SKILL.md`
  outside them.
  - the frontmatter's `name`, `description` and `metadata.wringer-command`, and the `#` title;
  - the lines between `<!-- repo: conventions -->` and the next `<!-- /repo -->`.
- Leave `references/exit-codes.md`, `references/envelope.md`, `references/when-it-goes-wrong.md` and
  this file unchanged. The template ships them, and an upgrade replaces them.
- Leave `metadata.wringer-template` in the `SKILL.md` frontmatter as it is. `bun verify lint`
  compares it with the hash of the installed template. When `lint` fails with check `template`, run
  `bun verify guide maintain`, and follow its steps to upgrade the template.
