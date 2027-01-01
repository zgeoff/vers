# simulator

Play on a simulated laptop and phone with disposable services. Each device keeps its saves when you
close its tab. The laptop starts signed in, and a command without `--device` goes to it.

## Sub-features

- Start a fight and advance the clock while the laptop has no connection.
- Take the account over on the phone, or sign out.
- Ship new content or a new rules file during play.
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
bun verify simulator sign-in --device phone
bun verify simulator open-tab --device phone
bun verify simulator ship-update --part rules
bun verify simulator earn-pay --device phone
bun verify simulator read-player
bun verify simulator read-steps
```

## Gotchas

A device that lost the account learns of it the next time it sends. Send from that device before you
look for its notice.

A delayed reply stays pending through the next step. Reading the player takes no step. `save-steps`
writes a file only if replay finds a rule violation at rest.
