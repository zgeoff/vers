import type { ComponentType } from 'react';
import type { GamePath } from '../../address';
import { CodexPanel } from '../../codex';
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

export interface GameRoute {
  readonly path: GamePath;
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

const ROUTES: ReadonlyArray<GameRoute> = [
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
  ...listFeatures().map((feature) => buildFeatureRoute(feature)),
];

// the route that a path of the game shows, or null for a path with none
export function pickRoute(path: string): GameRoute | null {
  return pickNodeID(path) === null
    ? (ROUTES.find((route) => route.path === path) ?? null)
    : EXPLORE;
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
