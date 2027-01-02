# The game on the desktop

The desktop app is the same game in a small [Tauri](https://v2.tauri.app/) window. A compiled Bun
program beside the window holds the device, the rules and the saves, and the window only draws. The
app offers everything that [the browser](./web-app.md) does.

## Shape

```mermaid
flowchart LR
  subgraph V["web view"]
    C["game client: screens, map, fight view"]
  end
  R["window's Rust side"]
  subgraph B["Bun program"]
    D["main thread: device and rules"]
    G["worker: game"]
    F["worker: features"]
  end
  C <-->|"Tauri channel"| R
  R <-->|"lines of JSON"| D
  D --> G
  D --> F
  D -->|"signed in"| S["web service"]
```

## Contracts

```ts
// apps/desktop, the Bun program's start file
const play = kind === 'account' ? startAccountPlay(parts) : startOfflinePlay(parts);
const pages = acceptProgramPages(writeLine, (ports) => {
  serveApp(ports.app, app); // signing in, the settings, the save's file
  serveDevice(ports, play.openPage());
});

// apps/desktop, the page: the same mountGame as the browser's
const device = connectDevice(() => openWindowPort({ connect, send })); // the window's two commands
mountGame(container, { ...parts, device });
```

- The window's Rust side starts the Bun program and owns it, so a reload of the page never loses it.
  The page has two commands: one connects a
  [Tauri channel](https://v2.tauri.app/develop/calling-frontend/) that carries the program's lines,
  and one sends a line. A new connection replaces the last one.
- The [single-instance plugin](https://v2.tauri.app/plugin/single-instance/) keeps one window.
- [`libs/device-contract`](./device.md#the-interface) crosses as one JSON message for each line. The
  program writes its log to standard error, never among the messages.
- A page sends a hello first, and reads nothing until the program has repeated it.
- `adapters/device-desktop` holds the save folder's lock, the rules files on the disk and the
  session in the system's keychain.

## Constraints

**The files:**

- One folder holds everything that the app keeps: the settings, the sign-in, `account/` for the
  account's play, and `offline/` with a folder for
  [the completely offline save](./offline-game.md#the-save). Bun's SQLite opens each save, so
  nothing is copied across to the window.
- One run of the program plays one save. When a page needs the other kind of play, or a new try at a
  save that couldn't open, the program exits, and the next run plays it.
- The window stores nothing. Clearing its data loses no play.

**When one half dies:**

- When the Bun program ends, the Rust side starts it again on the same files.
- When the window ends, the program's input closes, and it exits.
- When the page reloads during a fight, it connects again, and the fight goes on.

Have the program
[sign in through the system's browser](./accounts.md#signing-in-from-the-desktop-app). The window
can ask the program to sign in or sign a yes. Keep the session and tokens in the program.

Let only the game's bundled page talk to the program. Keep the window from opening any other page.
The program opens the site's pages in the system's browser.

### Updates

- The app checks for a newer build hourly and at each start. It downloads it whole, and shows a
  button. The player's press installs it and restarts the app. A press before the download ends
  waits for it. When no newer build comes, the page says so.
- The app keeps each downloaded build in `builds/` in its folder, and never changes the files that
  the player downloaded. When the player opens that first build, its window starts the newest
  installed one in its place.
- The new build [finishes an open fight](./rules-versions.md#constraints) with the rules file that
  it started on.

### Builds

- CI makes an unsigned build for Windows and one for Linux on each push to `main`, and tests each on
  its own system. When the whole run is green, it publishes the same files as a GitHub release. The
  site's front page links to the newest one.
- CI compiles the Bun program with
  [`bun build --compile`](https://bun.com/docs/bundler/executables), and passes each worker's file
  as an entry point. Never compile it ahead of time with `bun compile`. For Windows, add
  `--windows-hide-console`, so that no console opens beside the window.
- Each system draws with its own web view: Chromium on Windows, WebKit on macOS, and WebKitGTK on
  Linux. None of them runs the game or keeps a save, so the desktop app proves nothing about
  Safari's storage or its workers.

## Tests

- Run the device's shared cases against the compiled program, over its input and output, in
  `bun test`. They need no window.
- Run the browser's journey tests in the app, unchanged.
- Run the window tests in CI on the packed build of each system. On Linux, drive the window through
  [Tauri's WebDriver support](https://v2.tauri.app/develop/tests/webdriver/) and a display with no
  screen. On Windows, drive it through the web view's remote debugging port. On both, sell a drop,
  kill the Bun program, reopen, and check the gold.
- On each system, a save survives a crash, a full disk and an update.

## Decisions

- **The fights run in the Bun program,** on the other side of the line from the screens. It is the
  same runtime as the replay service's.
- **The app has every feature that the browser has.**
- **A download of about 109 MB is fine.**

## Designer's calls and assumptions

- **Keep Bun's just-in-time compiler in the program.** Fights run on
  [rules files that the program loads as it runs](./rules-versions.md#how-each-side-gets-the-functions).
  A program from `bun compile` can only [interpret](https://bun.com/docs/compiler/compatibility)
  code that it gets as it runs.
- **Use the Bun program for storage.** Tauri's store plugin saves after a delay, and its SQL plugin
  can't answer at once.
- In a trial, a compiled Bun program with SQLite in a worker handled 300 saves over lines of JSON
  with a median save time of 3.8 ms. A 2 MB message arrived intact. All 301 rows survived a forced
  kill.
- In a trial on Linux, a window drew a recorded fight at 30 frames a second. The longest gap was 35
  ms, and no line was lost or broken. After a reload in the middle, the page connected to the same
  program, and the fight ended when the recording says.
- **Don't start the program from the page.** In the same trial, a program that the page started
  through Tauri's shell plugin kept running after a reload, but the page could never read from it
  again.
- **Assumes that the channel works the same on macOS** as on Windows and Linux. Nobody has tried it
  there.

## Accepted risks

- **An unsigned build makes Windows warn before it opens.** The player sees the warning once, and
  can go on.
- **The Linux build needs WebKitGTK 4.1 on the computer.** Without it no window opens, and the error
  in a terminal names the missing library.

## Builder decides

- Where the save's folder is on each system, and how an update is fetched.
- Whether to build with [`--trim`](https://bun.com/docs/compiler/size), which leaves out Bun's own
  command line, about 47 MB on Linux. Bun calls it experimental, so keep it only when the app's
  tests pass on the trimmed program on every system. Include an update that finishes an open fight
  on its saved rules, then starts the next one on the newest.

## Out of scope

- Signed installers, which cost money.
- A phone app. An iPhone doesn't let an app start another program, as far as anyone here knows, so a
  phone needs its own way to run the device.
