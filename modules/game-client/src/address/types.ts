export type GamePath =
  | '/activity'
  | '/avatar'
  | '/avatars'
  | '/avatars/create'
  | '/codex'
  | '/explore'
  | '/explore/current'
  | '/market'
  | `/market/listing/${string}`
  | '/respite'
  | '/settings'
  | '/stash';

// the app that hosts the screens owns the address, and says where each path lives in it
export interface GameAddress {
  // where the player is
  readonly current: string;
  readonly buildHref: (path: GamePath) => string;
  readonly open: (path: GamePath) => void;
}
