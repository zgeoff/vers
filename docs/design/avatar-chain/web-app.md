# The game in the browser

The web app has two halves. The landing page, sign-in and account pages are drawn on the server, as
they always were. The game is one static page under `/play`, which opens with no connection and
holds no player's data. It mounts the same `modules/game-client` as [the desktop app](./desktop.md).

## Shape

```mermaid
flowchart LR
  R["server pages: sign-in, account"] -->|"/play"| P["static page"]
  P --> C["game client: screens, map, fight view"]
  C -->|"plain messages"| K["worker: device and rules"]
  K -->|"an account's avatar"| W["web service"]
  W --> G["game, features, accounts"]
  K -->|"completely offline"| L["local game's workers"]
  S["service worker"] -->|"saved files"| P
```

## Contracts

### Starting

```ts
// apps/web, in src/start-play.ts: the only place that picks the parts
mountGame(container, {
  device: connectDevice(openDevicePort), // to the account's device, or to the offline game's
  play: createPlay(…),
  address: createPageAddress('/play', globalThis),
  clock: systemClock,
  choice: createAvatarChoice(localStorage, kind),
  openSignIn,
  openAccount,
  takeSignOut,
  endSession,
  copy: createSavedCopy(…), // the page's side of the service worker
  recordFault,
  recordEvent, // posts it to the web server, which adds the player and sends it to Tinybird
});

// modules/game-client
declare function mountGame(container: Element, parts: GameParts): () => void;

interface GameParts {
  readonly device: DeviceLink; // the device's contract, over the worker's port
  readonly play: Play; // the kind that this page plays, and the way to the other one
  readonly address: GameAddressSource; // the app owns it. The client asks it to go somewhere
  readonly clock: Clock;
  readonly choice: {
    // the avatar that was chosen last, kept on this device
    readonly read: () => string | null;
    readonly write: (avatarID: string | null) => void;
  };
  readonly openSignIn: () => Promise<boolean>; // false when the site gives no answer, and the game stays open
  readonly openAccount: () => Promise<boolean>; // the same
  readonly takeSignOut: () => string | null; // the account that the account page asked to log out, for the first call alone
  readonly endSession: (accountID: string) => Promise<boolean>; // the site's own, after a sign-out
  readonly copy: {
    // the game's own files on this device
    readonly read: () => CopyState;
    readonly subscribe: (onChange: () => void) => () => void;
    readonly update: () => void; // opens the newest version that this device can get
  };
  readonly readStorage: () => Promise<StorageAnswer>;
  readonly scene: 'off' | 'on'; // off leaves the 3D scene out, and every screen works without it
  readonly recordFault: (cause: unknown) => void;
  readonly recordEvent: (event: GameEvent) => void; // what the player did, once it has happened
}

type GameEvent = ProductEvent | { name: 'avatar_created' }; // a new avatar counts in Umami

type StorageAnswer = 'best-effort' | 'kept' | 'not-offered'; // whether the browser agreed to keep the save

interface CopyState {
  readonly isSaved: boolean; // all of this version is on the device
  readonly hasUpdate: boolean; // a newer version waits for the player to open it
}
```

Before it mounts the game, the page asks which account the site has signed in, and saves a new one
as the device's session. With no answer, the game opens as the account that is saved here. When
nobody is signed in to the site, the game asks for a sign-in, and the play stays saved for its
account.

The account page, `/account`, holds the email, password, two-factor and log-out, and leads back to
the game. `openAccount` opens it. Logging out on the site or in the game logs out both, so the game
asks for a sign-in even with no connection. The site never runs the device. When this browser's game
is signed in to the same account, the account page therefore opens the game's settings, and the game
logs out as it does from its own button. The log-out request waits in `sessionStorage` and never in
the address, so a link from another site can't log a player out.

Each form between the game's "Sign in" and the end of a login, a sign-up or a password reset passes
on the address to return to, in the emailed links too. With no such address, the player lands on
`/play`. The web server answers each game address outside `/play`, such as `/explore`, with a
redirect to the same address under it.

Each load of the page plays one kind of avatar: the account's, or the completely offline ones.
Choosing an avatar of the other kind saves the choice and reloads the page, so the parts are picked
once. Past `start-play.ts`, a screen reads the kind only to name and offer the ways to play, and to
leave out what needs a server. After a sign-in on the site, the next load plays the account's
avatars: the site leaves a cookie, and the page removes it.

### The avatar list

The page asks its own device for the avatars that it plays. The avatars of the other kind come from
the list that the last page to play them left in `localStorage`. The list therefore opens with no
connection, and an account's page shows the offline avatars without starting their game.

| Player      | Sees                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------- |
| First visit | Sign in, or play completely offline                                                            |
| Signed out  | The local avatars, and sign in                                                                 |
| Signed in   | Both kinds. With no connection, an account avatar that was never opened here says it needs one |

A first visit needs a connection. Once the page is saved, the list opens without one.

One form [makes an avatar of any kind](./avatars.md#constraints). Signing out never touches a local
avatar.

## One static page

- A second Vite config in `apps/web` builds the page from a plain HTML file, without TanStack Start
  or its router. `modules/game-client` picks the screen for each path.
- The page has no inline script, and its policy is `script-src 'self'`. Never loosen it.
- A worker takes its policy from its own response. The device's worker may also run WebAssembly, and
  load from `blob:` a rules file whose hash it has checked.
- Calls go to `/api/game/`, `/api/features/` and `/api/accounts/` on the same site, so the session's
  cookie needs no change.
- Set `FEATURE_GAME_RENDERER=false` on the web app to leave the 3D scene out. The saved copy is
  checked by its hash, so the HTML never changes, and the server tells the page in a cookie.
- Each load of the page counts as one page view in Umami.

### The device in a worker

- An account's avatar plays in a shared worker, or in one tab's worker where the browser has no
  shared ones. A completely offline game runs in dedicated workers, because SQLite's files work only
  there.
- `adapters/device-browser` fills [the device's ports](./device.md#the-ports), and `device-http`
  makes its calls. The page tells the worker when it is visible.
- With two tabs, one plays and the other waits.

## The screens

The original screens, map and fight view move into `modules/game-client` with their tests, and look
and feel the same: the frame, navigation, 3D scene, world map, avatar viewer, fight plates,
portraits, attack bars and result panel.

| Screen that moves                                  | What it stops using                                       |
| -------------------------------------------------- | --------------------------------------------------------- |
| Activity, explore, current node, respite and stash | The server's check of the active avatar, and router links |
| Avatar, and the map's codex                        | Content drawn on the server                               |
| The avatar list, and the form that makes one       | Server functions that redirect                            |
| Navigation, the scene and notices                  | Server functions and router hooks                         |
| Game settings                                      | The page that they shared with account settings           |

- The fight view draws the frames that the device sends, and floats a number for each hit that takes
  life. It never works out a result.
- One line on the Game tab of the settings shows the content version, such as "Content 8".
- `/play` opens on Respite. With no avatar chosen on the device, it goes on to the avatar list, or
  to the form that makes one when the account has none.
- When the player steps back from a fight, the page shows what the run has given, and the choice to
  retry after a defeat.
- While a run goes on, a line on every screen says how many fights wait to be sent, and whether the
  browser agreed to keep the save. It goes away when play stops.
- After another device takes the game, the page offers to play here, and the settings still open, so
  the player can log out.
- A line above each screen says that there is no connection, how far a catch-up has come, or why
  play has stopped and what the player can do. When play can't be sent, it counts down the last hour
  that play can go on. Only a stop that ends the run for good also opens a dialog.
- When the app is too old for the newest rules, a screen says to update.
- The map and the attack bars keep their own frame timers, because they only draw.
- [A yes](./accounts.md#a-yes) is asked in one place in the client, outside each feature's screen.
- A screen that needs a server says so with no connection, and tries again. A button that needs one
  stays, and says so when the player presses it.

### Coming back after time away

Show the progress, the levels, the drops and the kills of the time away, once.

- Time away begins when the last visible game tab hides, and goes on through hidden play and
  catch-up. When the app closed with no signal, count only the catch-up.
- On the return, take the time once. Include each fight that closed up to it, and leave out the ones
  that the player watched. A second time away is a second summary, even when the first still waits.
- [The store](./device-store.md#constraints) saves which fights belong to each summary, in the write
  that closes the fight. It drops them once the player has seen them and they are paid or lost.
- Take XP and kills from each fight that the device saved, except a lost one. Count them all from
  the start, say how much still waits until the game has paid, and show no drop before then. Then
  read [the rewards](./delivery.md#what-the-device-reads) and match them by entry ID.
- After a restore, count the paid fights of each unseen summary again from the rewards. A fight that
  is no longer paid waits until it's paid again or lost. A summary that the player has seen never
  comes back. When a read of the rewards answers `restart`, the session changes or play is sent
  again, drop what was read, and start again with fresh news.
- Say when a fight waits to be sent, and when it waits to be checked. When the avatar is held, say
  that the fight is being checked.

## Constraints

### Updates

- The service worker covers `/play` alone, so it never touches sign-in. Set `PLAY_SAVED_COPY=off` on
  the web app to remove it from every browser at the next check online.
- It saves each build as a whole set of files with hashed names. A new set takes over only once all
  of it is saved and no page of the old build is open. A page shows a button that reloads the game,
  and never reloads by itself.
- A page checks for a new build hourly.
- The new build opens the same save, finishes an open fight with
  [the rules file that it started on](./rules-versions.md#constraints), and starts the next on the
  newest.
- A page that meets a save from a newer build changes nothing, and says to connect and reload.
- A navigation asks the server first, and uses the saved page after 5 seconds with no answer. A late
  answer is dropped. A page and its workers get files from the set of their own build alone. The
  service worker never saves an answer from `/api/`.

### Downloads, and "ready offline"

- On the first game page, save everything that either kind of play needs: the client, the device,
  the map, the fight view, SQLite, and the game and features with their rules and content. A player
  can then start a completely offline avatar with the network already off. SQLite's WebAssembly is
  909 KB, or 415 KB with gzip.
- Save the rules file that an account's avatar fights by once the device has fetched it.
- Say "ready offline" only once the set, the avatar and its rules are all saved. Until then, say
  what is missing.
- Ask the browser to keep the storage at the first start. Safari can
  [delete a site's data after seven days of use without a visit](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/),
  so say so beside [Download](./offline-game.md#download-and-load).

## Tests

- **An update in the middle of a fight.** Build two versions with different rules. In Chromium,
  Firefox and WebKit, close a fight midway on the first, save the second, cut the network and
  reopen. The fight ends as it would have without the update, and pays once. The next uses the new
  rules.
- **The journey.** Sign in, make an avatar, wear a sword, fight, sell a drop, close the browser and
  find it all there. Repeat it with a completely offline avatar and the network off.
- The game client's bundle has no device, fight rules, server code or router in it.
- The page's policy blocks an inline script, and the device's worker refuses a rules file whose hash
  is wrong.
- Two tabs, a shared worker that dies, and a browser with no shared workers.
- Move the original browser cases with their screens.

## Decisions

- **One address has every way to play,** and the game lives under `/play`.
- **Fights never run on the page's side,** in this app or any other.
- **The original screens stay as they are,** and move.

## Designer's calls and assumptions

- **Build `/play` separately.** TanStack Start's SPA mode prerenders one shell for the whole app,
  and `ssr: false` still renders the shell on the server with a fresh security code.
- **Assumes that the new build can finish the old fight.** The first test proves it. If it can't,
  the old build has to finish the fight before the new one opens.
- **Assumes that the worker's policy lets it load a rules file.** If a browser blocks it, serve the
  file from the saved set.

## Accepted risks

- **Nobody has tried a real iPhone or Android phone.** One may freeze a tab, or clear a site's data.
  Never say that the game works on a device until somebody has tried it.
- **A tab that stays open keeps the old build.** It works, and shows the button.
- **A script that runs on another page of the site can change the saved files.** It could already
  read and change the save, because the game shares the site's address.

## Builder decides

- How often a frame is sent, what the button says, and how the bundles are split.
