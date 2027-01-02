# Play completely offline

A completely offline avatar has no server. The same game and the same features run on the player's
own device, and pay at once. Every app offers it, beside the avatars of an account. The save stays
on that device, and the player can download it and load it in another browser or in the desktop app.

An avatar that belongs to an account plays with no connection too, but its loot waits for the
server. [The device](./device.md) covers that.

## Shape

```mermaid
flowchart LR
  C["game client"] -->|"plain messages"| D["device"]
  C -->|"game and feature calls"| D
  D --> G["game's worker: startGame"]
  D --> F["features worker: startFeatures"]
  F -->|"pay, read reports"| G
  G --> S[("game.db, save.db")]
  F --> T[("features.db")]
```

## Contracts

### The local parts

```ts
// modules/local-game. In an app, only a start file calls these, each in a worker of its own
const game = await startLocalGame({
  files, // opens game.db and save.db
  createLink, // gets the save's account, and serves the device and the features worker as it
  image, // the rules file and the content that the app was built with
  replay: createTrustingReplay(importRules), // takes the device's word, and rolls the drops
  clock,
  random,
  reportError,
});
const features = await startLocalFeatures({ files, link, game: gameCalls, clock });
```

- The local game calls the service's own `startGame`. Every yes counts, the keys come from the 32
  random bytes in `save.db`, and time away never runs out.
- The game runs in one worker, and the features in another, so a feature that loops for ever stops
  no fight. When the features worker hasn't answered its health call for 10 seconds, and the game's
  has, end it and start another.
- Only features without the `online` tag start. A [generated list](./walls.md#generated-lists) names
  the tagged ones, and the client leaves their pages out, so an offline avatar never sees a market.
- [The trusting stand-in](./proving.md#constraints) for replay compares nothing.

### The save

```ts
// modules/local-game. Each app fills it, with folders in the browser's own storage or on the disk
interface SaveFolders {
  readonly createEmpty: () => Promise<SaveFolder>; // a folder that was never used
  readonly makeCurrent: (folder: SaveFolder) => Promise<void>; // one atomic write
}

// a downloaded save, compressed with gzip: this as one line of JSON, a line feed, then each file's bytes
interface SaveHeader {
  readonly version: 1;
  readonly files: ReadonlyArray<{
    readonly name: 'features.db' | 'game.db' | 'save.db';
    readonly length: number;
    readonly sha256: string; // hex
  }>;
}
```

| File          | Holds                                                                      |
| ------------- | -------------------------------------------------------------------------- |
| `game.db`     | The avatars, their play and their goods, as [the service's](./delivery.md) |
| `features.db` | Each feature's rows                                                        |
| `save.db`     | One row that never changes: the save's account ID and its 32 random bytes  |

In the browser, each save has a name of its own, which its folder, its device store and its session
all share, and one IndexedDB write names the save that plays. The next start opens that one and
removes the others.

The device's own store goes with the save. In the desktop app it is `play.db`, in the same folder.
The two files commit separately. When the device is ahead, it sends its links again, and the game
skips those it holds. When the game is ahead, the device goes on from what the game holds.

### Download and load

```ts
// the Game tab of the settings offers both, to a completely offline player alone
await localSave.download(); // → { kind: 'ready', file } | { kind: 'refused' }
await localSave.load(chosenFile); // → { kind: 'loaded' }, then the page reloads
//   | { kind: 'refused', why: 'cannot-open' | 'damaged' | 'newer' | 'no-room' | 'not-a-save' }
```

## Constraints

**Playing:**

- One tab, or one desktop window, plays a save at a time. A second one says that the other is
  playing, and opens the save by itself once the first closes.
- [Ask the browser to keep the storage](./web-app.md#downloads-and-ready-offline) at each start.
  Until it agrees, warn beside Download that the browser may delete the save.
- An update to the app adds its rules version beside the old one. The new build
  [finishes an open fight](./rules-versions.md#constraints) with the rules file that it started on.
- When a save can't open, say why, and never make an empty one over it.
- Don't offer completely offline play in a browser window that can't keep SQLite's files, such as a
  private one in Safari.

**Downloading:**

1. Have the device [send all play up to the tap](./device.md#constraints) while the fight on screen
   continues.
2. Copy each worker's files into an empty folder. Copy `features.db` before `game.db` so the copy
   never records a quest as paid without the gold in the game.
3. Settle every stored entry in the game copy. Leave each avatar idle with no open stage or repeat,
   and remove the rules files.
4. Return the copy as the download. When any step fails or takes over 30 seconds, answer `refused`,
   offer Retry and give no file.

- Leave a fight that is open when the files are copied out, and tell the player beside Download.
  Keep its start in the history, because the avatar's next start would otherwise repeat the fight.

**Loading:**

1. Check the header, each length and each hash. The file holds each of the three once, and no bytes
   after them. Ignore any rules file in the save, because it is code.
2. Write the files into an empty folder. Open each one with
   [`openFile`](./sqlite.md#opening-and-using-a-file), which refuses a file that is newer or isn't
   its own. Run `integrity_check`. Refuse a file whose schema differs from the one that the app
   makes, because a trigger of a stranger's could put code back into the rules.
3. Check that `game.db` and `features.db` belong to the account in `save.db`.
4. Start the local game on the folder once, and stop it. Refuse a save that can't start.
5. Make the folder the current one, with a fresh device store, and reload. The device signs in to
   the local game with a new device ID. Every avatar is idle until a tap.

- When the first four steps take over 30 seconds, refuse the load. The page waits longer than that,
  so a load never lands after the page said that nothing was replaced.
- After step 5, the device saves its new ID before it calls `takeDevice`. When the reply is lost and
  the page closes, the next start asks for a higher sign-in number and takes the save with the same
  ID.
- Until step 5, the current save is untouched, so a crash or a refusal loses nothing. After it, the
  replaced save is gone. Offer Download before Load.
- A save with an older play format [is wiped](./switch.md#wiping-saved-avatars), as any other is.
- No service ever takes a save file.

## Tests

Run these in Chromium, Firefox and WebKit, and on the desktop's files:

| Case                                                                       | What must hold                                          |
| -------------------------------------------------------------------------- | ------------------------------------------------------- |
| [Each solo feature's examples](./walls.md#play-both-ways)                  | The same rows as online                                 |
| A second tab opens, then the first closes                                  | It says that the first one plays, then opens the save   |
| A download is taken while a quest pays, then loaded in another browser     | The quest pays once                                     |
| A download with a fight open                                               | Earlier rewards are there once, and the source plays on |
| A delivery's reply is lost during a download                               | `refused`, no file, and one reward after Retry          |
| A bad header, a bad hash, a file under another's name, another save's file | Each is refused, and the current save plays on          |
| The page closes at each step of a load                                     | The old save or the new one opens, never a mix          |
| The storage is full, in play and in a load                                 | It says so, and the save still opens                    |
| A save goes from the browser to the desktop app and back                   | The same avatar, gear and goods                         |
| A month away                                                               | All of it is played                                     |

## Decisions

- **Completely offline is a way to play in every app,** at the same address and in the same form as
  the others. Its avatars never come online.
- **A save can move between a browser and the desktop app.**

## Designer's calls and assumptions

- **Loading replaces the save.** Keeping several saves would require naming and listing them.
- **The download is settled in a copy,** so the player keeps playing while it is made.

## Accepted risks

- **A player can change their own save.** No other player ever meets it.
- **A browser may delete a save.** The game warns, and offers Download.
- **A load can't be undone** unless the player downloaded the old save first. The form says so.

## Builder decides

- The name of the downloaded file, and the wording of each warning.
