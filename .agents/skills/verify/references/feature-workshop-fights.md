# workshop-fights

Try a build against enemies in a local content file.

## Sub-features

- Run `play` to see win rates, margins and examples of wins and losses.
- Run `compare` to play both setups on the same seeds and see what changed from the first to the
  second.
- Run `explain` to see one fight's waves, damage and last moments.

## How a user reaches it

Run `bun workshop fight --help` from the repo root. Use the
[starting content](../../../../modules/play/starting-content.json) with pool `woods`, or copy the
file and change the wolf's life.

## How to drive it

On the `workshop` target, use `--second-build` to change the build or `--second-content-file` to
change the enemies. To replay a win or loss, use a fight number from `lookAt` with the same content,
build, difficulty, pool and seed. Fight numbers start at zero.

```wringer
bun verify exec -- bun workshop fight play --content-file modules/play/starting-content.json --pool woods --difficulty 1 --build '{"level":1}'
bun verify exec -- bun workshop fight compare --content-file modules/play/starting-content.json --pool woods --difficulty 1 --build '{"level":1}' --second-build '{"level":2}'
bun verify exec -- bun workshop fight explain --content-file modules/play/starting-content.json --pool woods --difficulty 1 --build '{"level":1}' --fight 14 --moments 10000
bun verify exec -- bun workshop fight play --content-file modules/play/starting-content.json --pool missing --difficulty 1 --build '{"level":1}'
```

## Gotchas

- Pass a pool that the content file lacks to check that the workshop rejects it. Read the workshop's
  answer in the failed check's data.
- When `momentsLeftOut` is positive, `moments` omits earlier events. For the hits shown, sum
  `lost.points` because a final hit can deal more damage than the target had left.
