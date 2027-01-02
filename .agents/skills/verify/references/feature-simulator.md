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
- Play a completely offline avatar, in a world with no services.

## How a user reaches it

Before starting the world, select the simulator target with `bun verify use --target simulator`.
Then run `bun verify up`, or `bun verify up --world offline` for a completely offline avatar.

## How to drive it

```wringer
bun verify simulator open-tab
bun verify simulator start-fight --place 0
bun verify simulator pass-time --minutes 1
bun verify simulator sign-in --device phone
bun verify simulator open-tab --device phone
bun verify simulator earn-pay --device phone
bun verify simulator read-player
bun verify simulator read-steps
```

## Gotchas

A device that lost the account learns of it the next time it sends. Send from that device before you
look for its notice.

An offline world refuses a command that needs a connection or a second device, such as `sign-in`. To
change the kind of a running world, run `bun verify up --restart --world online` or
`--world offline`.

A delayed reply stays pending through the next step. Reading the player takes no step. `save-steps`
writes a file only if replay finds a rule violation at rest.
