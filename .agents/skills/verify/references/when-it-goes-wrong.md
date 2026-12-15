# When it goes wrong

Read the part that matches what you saw while you checked a change.

## A command fails

Follow the row for its exit code and `error.code` in [Exit codes](exit-codes.md).

## The feature doesn't do what its map says

- When your change broke the feature, fix the app's code. Run `bun verify up --restart` and
  `bun verify doctor`, and drive the feature again. `done` warns with `stale-app` when the app runs
  older code than your worktree.
- When the map is wrong, or you mean to change what it describes, follow
  [Keep the map true](edit-the-skill.md#keep-the-map-true) to fix the map, and run
  `bun verify lint`.
- When you can't check a path, such as a write that a read-only target refuses, or a path blocked by
  a bug your change didn't cause, name it in `--not-reached` and go on.

## Write the verdict

Write in `--checked` what you did and what you then saw. Add `--not-reached` with what you could not
check and why, or pass it alone when you checked nothing. Keep each text to 1,000 characters. The
report prints both in the PR, so write what a reviewer needs, and no secret.

## `done` warns

When the output of `done` holds `warnings`, do what each `hint` says, drive the feature again, and
run `done` again. A warning you leave shows in the report as a warning sign, and so does a verdict
with no `--checked` text.
