import type { Page } from '@playwright/test';
import type { startSuiteWorld } from '../start-suite-world';

// changes a script of the page as the site gives it
export type EditScript = (script: string) => string;

export interface DeviceOptions {
  readonly isSignedIn?: boolean;

  // whose device it is, when a test has more than one player
  readonly accountID?: string;

  // it can hold the files of an offline game, and draws no 3D map, which a test host does slowly
  readonly canPlayOffline?: boolean;

  // false in a browser that cannot draw the map
  readonly hasGraphics?: boolean;
}

// The game as a player has it, in a browser on the site or in the window of the desktop app.
export interface PlayPage {
  readonly world: Awaited<ReturnType<typeof startSuiteWorld>>;
  readonly faults: ReadonlyArray<string>;

  // another device of the same player, with a save of its own
  readonly openDevice: (options?: DeviceOptions) => Promise<Page>;

  // nothing of the site answers, as in flight mode
  readonly setOnline: (value: boolean) => Promise<void>;

  // while the disk is full, no save of this page's device works
  readonly setDiskFull: (page: Page, value: boolean) => Promise<void>;

  // Damages the account's save so that no game opens it. Call it while the game is closed. It answers
  // with the way to remove the damage, which leaves no save.
  readonly damageSave: (page: Page) => Promise<() => Promise<void>>;

  // the enemies of a completely offline game drop each item that they can, on each later device
  readonly dropEverything: () => void;

  // answers once this device can open the game with no connection
  readonly waitUntilSaved: (page: Page) => Promise<void>;

  // answers once the page is the one that a player sees after a sign-out
  readonly waitForSignOut: (page: Page) => Promise<void>;

  // presses the button, and answers with the path of the file
  readonly downloadSave: (page: Page) => Promise<string>;

  // answers once a save that loads has begun to take its place beside the one that plays
  readonly waitForSecondSave: (page: Page) => Promise<void>;

  // ends the device at once, and answers with a page of the one that follows
  readonly crash: (page: Page) => Promise<Page>;

  // closes the game as a player does, and answers with the way to open it again on this device
  readonly closeGame: (page: Page) => Promise<() => Promise<Page>>;
  readonly stop: () => Promise<void>;
}
