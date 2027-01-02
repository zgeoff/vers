import type { ComponentType } from 'react';
import type { GamePath } from '../../address';
import { CodexPanel } from '../../codex';
import type { PlayKind } from '../../device/types';
import { collectPlayFeatures } from '../../feature-host/collect-play-features';
import { FeatureHost } from '../../feature-host/feature-host';
import { listFeatures } from '../../feature-host/list-features';
import { ScreenLayout } from '../../layout';
import { AvatarCreatePage } from '../../live/avatars/avatar-create-page';
import { AvatarPage } from '../../live/avatars/avatar-page';
import { AvatarsPage } from '../../live/avatars/avatars-page';
import { ActivityPage } from '../../live/pages/activity-page';
import { ExploreCurrentPage } from '../../live/pages/explore-current-page';
import { ExplorePage } from '../../live/pages/explore-page';
import { pickNodeID } from '../../live/pages/pick-node-id';
import { RespitePage } from '../../live/pages/respite-page';
import { SettingsPage } from '../../live/pages/settings-page';
import { StashPage } from '../../live/pages/stash-page';
import type { Presentation, SceneKey } from '../../rendering';
import { NoSuchPage } from '../frame/no-such-page';

export interface GameRoute {
  // null for the page that stands in for every address with no screen
  readonly path: GamePath | null;
  readonly title: string;
  readonly presentation: Presentation;

  // a sheet leaves the scene behind it as it was
  readonly scene?: SceneKey;
  readonly needsAvatar: boolean;
  readonly Page: ComponentType;
}

const EXPLORE: GameRoute = {
  path: '/explore',
  title: 'vers | Explore',
  presentation: 'focus',
  scene: 'worldmap',
  needsAvatar: true,
  Page: ExplorePage,
};

const OWN_ROUTES: ReadonlyArray<GameRoute> = [
  {
    path: '/activity',
    title: 'vers | Activity',
    presentation: 'ambient',
    needsAvatar: true,
    Page: ActivityPage,
  },
  {
    path: '/avatar',
    title: 'vers | Avatar',
    presentation: 'ambient',
    needsAvatar: true,
    Page: AvatarPage,
  },
  {
    path: '/avatars',
    title: 'vers | Avatars',
    presentation: 'ambient',
    needsAvatar: false,
    Page: AvatarsPage,
  },
  {
    path: '/avatars/create',
    title: 'vers | Create an Avatar',
    presentation: 'ambient',
    needsAvatar: false,
    Page: AvatarCreatePage,
  },
  {
    path: '/codex',
    title: 'vers | Codex',
    presentation: 'ambient',
    needsAvatar: false,
    Page: CodexPanel,
  },
  EXPLORE,
  {
    path: '/explore/current',
    title: 'vers | World Map Encounter',
    presentation: 'focus',
    scene: 'worldmap',
    needsAvatar: true,
    Page: ExploreCurrentPage,
  },
  {
    path: '/respite',
    title: 'vers | Respite',
    presentation: 'focus',
    scene: 'respite',
    needsAvatar: true,
    Page: RespitePage,
  },
  {
    path: '/settings',
    title: 'vers | Settings',
    presentation: 'ambient',
    needsAvatar: false,
    Page: SettingsPage,
  },
  {
    path: '/stash',
    title: 'vers | Stash',
    presentation: 'ambient',
    needsAvatar: true,
    Page: StashPage,
  },
];

// built once, because a page that changes its component between two draws starts again
const ROUTES: Readonly<Record<PlayKind, ReadonlyArray<GameRoute>>> = {
  account: buildRoutes('account'),
  offline: buildRoutes('offline'),
};

const NO_SUCH_PAGE: GameRoute = {
  path: null,
  title: 'vers | Page not found',
  presentation: 'ambient',
  needsAvatar: false,
  Page: NoSuchPage,
};

// the route that a path of the game shows, or null for the way in, which leads on to a screen
export function pickRoute(path: string, kind: PlayKind): GameRoute | null {
  if (path === '/') {
    return null;
  }

  return pickNodeID(path) === null
    ? (ROUTES[kind].find((route) => route.path === path) ?? NO_SUCH_PAGE)
    : EXPLORE;
}

function buildRoutes(kind: PlayKind): ReadonlyArray<GameRoute> {
  const features = collectPlayFeatures(listFeatures(), kind);

  return [...OWN_ROUTES, ...features.map((feature) => buildFeatureRoute(feature))];
}

function buildFeatureRoute(feature: ReturnType<typeof listFeatures>[number]): GameRoute {
  const screen = feature.screen;

  return {
    path: feature.path,
    title: `vers | ${screen.title}`,
    presentation: 'ambient',
    needsAvatar: true,
    Page: () => (
      <ScreenLayout title={screen.title}>
        <FeatureHost feature={{ name: feature.name, title: screen.title }}>
          <screen.Page />
        </FeatureHost>
      </ScreenLayout>
    ),
  };
}
