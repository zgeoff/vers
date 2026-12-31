import type { Presentation, SceneKey } from '../../rendering';

type ScreenName =
  | 'activity'
  | 'avatar'
  | 'avatar-create'
  | 'avatars'
  | 'codex'
  | 'explore'
  | 'explore-current'
  | 'respite'
  | 'settings'
  | 'stash';

export interface GameRoute {
  readonly screen: ScreenName;
  readonly title: string;
  readonly presentation: Presentation;

  // a sheet leaves the scene behind it as it was
  readonly scene?: SceneKey;
  readonly needsAvatar: boolean;

  // the node that the path opens on the map
  readonly nodeID?: string;
}

const EXPLORE: GameRoute = {
  screen: 'explore',
  title: 'vers | Explore',
  presentation: 'focus',
  scene: 'worldmap',
  needsAvatar: true,
};

const ROUTES: ReadonlyMap<string, GameRoute> = new Map([
  [
    '/activity',
    {
      screen: 'activity',
      title: 'vers | Activity',
      presentation: 'ambient',
      needsAvatar: true,
    },
  ],
  [
    '/avatar',
    { screen: 'avatar', title: 'vers | Avatar', presentation: 'ambient', needsAvatar: true },
  ],
  [
    '/avatars',
    { screen: 'avatars', title: 'vers | Avatars', presentation: 'ambient', needsAvatar: false },
  ],
  [
    '/avatars/create',
    {
      screen: 'avatar-create',
      title: 'vers | Create an Avatar',
      presentation: 'ambient',
      needsAvatar: false,
    },
  ],
  [
    '/codex',
    { screen: 'codex', title: 'vers | Codex', presentation: 'ambient', needsAvatar: false },
  ],
  ['/explore', EXPLORE],
  [
    '/explore/current',
    {
      screen: 'explore-current',
      title: 'vers | World Map Encounter',
      presentation: 'focus',
      scene: 'worldmap',
      needsAvatar: true,
    },
  ],
  [
    '/respite',
    {
      screen: 'respite',
      title: 'vers | Respite',
      presentation: 'focus',
      scene: 'respite',
      needsAvatar: true,
    },
  ],
  [
    '/settings',
    { screen: 'settings', title: 'vers | Settings', presentation: 'ambient', needsAvatar: false },
  ],
  [
    '/stash',
    { screen: 'stash', title: 'vers | Stash', presentation: 'ambient', needsAvatar: true },
  ],
]);

// the screen that a path of the game shows, or null for a path with none
export function pickRoute(path: string): GameRoute | null {
  const nodeID = /^\/explore\/node\/(?<nodeID>[^/]+)$/u.exec(path)?.groups?.['nodeID'];

  return nodeID === undefined ? (ROUTES.get(path) ?? null) : { ...EXPLORE, nodeID };
}
