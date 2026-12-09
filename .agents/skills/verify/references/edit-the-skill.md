# Edit the skill

- When your change adds a feature, add it to the registry with a name, a summary and an area, and
  write its file. After you change this skill, a feature file or the registry, run
  `bun verify lint`. Fix each failure it reports, and read each warning.
- Give each feature a map in its own file, `references/feature-<name>.md`, in the shape that "Write
  a map" in `SKILL.md` shows. Write a fact that holds for every feature, such as how to sign in or a
  fake clock, once, in the `conventions` block of `SKILL.md`.
- Write each line of a `wringer` block as one whole command, as an agent types it, or as a `#`
  comment. `bun verify lint` runs each line through the CLI's parser and the command's arguments,
  and fails a line with a pipe, a variable, a substitution or a placeholder such as `<id>`. Put a
  command that needs a placeholder in inline code in the prose.
- Leave every `bash` and `sh` block out of a feature file: `lint` fails one. Leave out `up`, `down`,
  `attach`, `detach`, `done` and `publish` too: the agent runs them around its check, as "Check a
  change" in `SKILL.md` says.
- Say in order how a user reaches something, and what the user then sees. Never write a run of
  commands with a result to check after each one: that run is a test, and it goes in the repo's
  tests. `lint` warns with check `script` on a `wringer` block of more than 8 lines, a line with
  `--expect-data`, and a numbered list. Read each warning, and keep what it names only when the map
  needs it.
- Write what a user can see, and leave out each exact output, following "Keep the map true" in
  `SKILL.md`.
- Edit only these parts of `SKILL.md`. An upgrade of the template replaces every line of `SKILL.md`
  outside them.
  - the frontmatter's `name`, `description` and `metadata.wringer-command`, and the `#` title;
  - the lines between `<!-- repo: <block> -->` and the next `<!-- /repo -->`.
- After you change the registry, write `references/features.md` with
  `bun verify features --markdown --get markdown > <skill folder>/references/features.md`. The file
  is the repo's own, and an upgrade keeps it. When `bun verify lint` fails with check
  `feature-table`, run the command again.
- Leave `references/exit-codes.md`, `references/envelope.md`, `references/when-it-goes-wrong.md` and
  this file unchanged. The template ships them, and an upgrade replaces them.
- Leave `metadata.wringer-template` in the `SKILL.md` frontmatter as it is. `bun verify lint`
  compares it with the hash of the installed template. When `lint` fails with check `template`, run
  `bun verify guide maintain`, and follow its steps to upgrade the template.
