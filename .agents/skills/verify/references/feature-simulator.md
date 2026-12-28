# simulator

The simulator runs one laptop against disposable services. It keeps the laptop's saves when you
close the tab.

## Sub-features

- Start a fight and advance the clock while the laptop has no connection.
- Lose or delay a reply, close a tab or interrupt a service.
- Read the player's rewards and replay the recorded steps.

## How a user reaches it

Choose the simulator target with `bun verify use --target simulator` before starting the world.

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

A delayed reply stays pending through the next step. Reading the player takes no step. A manual save
writes a file only if replay finds a broken rule at rest.
