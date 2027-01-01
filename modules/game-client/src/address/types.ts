import type { screens } from '../screens.generated';

export type GamePath =
  | '/activity'
  | '/avatar'
  | '/avatars'
  | '/avatars/create'
  | '/codex'
  | '/explore'
  | '/explore/current'
  | `/explore/node/${string}`
  | '/respite'
  | '/settings'
  | '/stash'
  | `/${keyof typeof screens}`;

// the app that hosts the screens owns the address, and says where each path lives in it
export interface GameAddress {
  // where the player is
  readonly current: string;
  readonly buildHref: (path: GamePath) => string;
  readonly open: (path: GamePath) => void;

  // goes there with no step back to where the player was
  readonly replace: (path: GamePath) => void;
}

// the address as an app holds it, which can also change from outside, as when the player goes back
export interface GameAddressSource {
  readonly read: () => string;
  readonly buildHref: (path: GamePath) => string;
  readonly open: (path: GamePath) => void;
  readonly replace: (path: GamePath) => void;
  readonly subscribe: (onChange: () => void) => () => void;
}
