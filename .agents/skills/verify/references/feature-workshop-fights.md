# workshop-fights

Try a build against enemies in a local content file.

## Sub-features

- `play` gives win rates, margins and examples of wins and losses.
- `compare` plays both sides on the same seeds and reports changes from the first to the second.
- `explain` shows one fight's waves, damage and last moments.

## How a user reaches it

Run `bun workshop fight --help` from the repo root. Use the
[woods fixture](../../../../apps/workshop/woods.json) with pool `woods`, or try a copy with a
different wolf life.

## How to drive it

On the `workshop` target, use `--second-build` to change the build or `--second-content-file` to
change the enemies. To replay a win or loss, use a fight number from `lookAt` with the same content,
build, difficulty, pool and seed. Fight numbers start at zero.

```wringer
bun verify exec -- bun workshop fight play --content-file apps/workshop/woods.json --pool woods --difficulty 1 --build '{"level":1}'
bun verify exec -- bun workshop fight compare --content-file apps/workshop/woods.json --pool woods --difficulty 1 --build '{"level":1}' --second-build '{"level":2}'
bun verify exec -- bun workshop fight explain --content-file apps/workshop/woods.json --pool woods --difficulty 1 --build '{"level":1}' --fight 14 --moments 10000
bun verify exec -- bun workshop fight play --content-file apps/workshop/woods.json --pool missing --difficulty 1 --build '{"level":1}'
```

## Gotchas

- A missing pool exercises a refusal. Read the workshop's answer in the failed check's data.
- When `momentsLeftOut` is positive, the list omits earlier hits. Sum the points lost, since a final
  hit can deal more damage than the target had left.
