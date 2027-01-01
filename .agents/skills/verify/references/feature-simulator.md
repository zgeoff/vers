# simulator

Play on one simulated laptop with disposable services. The laptop keeps its saves when you close the
tab.

## Sub-features

- Start a fight and advance the clock while the laptop has no connection.
- Lose or delay a reply, close a tab or interrupt a service.
- Read the player's rewards and replay the recorded steps.
- Play random runs with `blast`, in worlds of their own.

## How a user reaches it

Before starting the world, select the simulator target with `bun verify use --target simulator`.

## How to drive it

```wringer
bun verify simulator open-tab
bun verify simulator start-fight --place 0
bun verify simulator set-connection --to off
bun verify simulator pass-time --minutes 1
bun verify simulator set-connection --to on
bun verify simulator settle
bun verify simulator read-player
bun verify simulator read-steps
```

## Gotchas

A delayed reply stays pending through the next step. Reading the player takes no step. `save-steps`
writes a file only if replay finds a rule violation at rest.
