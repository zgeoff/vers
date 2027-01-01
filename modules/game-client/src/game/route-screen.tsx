import { match } from 'ts-pattern';
import { CodexPanel } from '../codex';
import { setStartNode } from '../device/state/set-start-node';
import { ExploreNodeFocus, ExplorePanel } from '../explore';
import { AvatarCreatePage } from '../live/avatars/avatar-create-page';
import { AvatarPage } from '../live/avatars/avatar-page';
import { AvatarsPage } from '../live/avatars/avatars-page';
import { ActivityPage } from '../live/pages/activity-page';
import { ExploreCurrentPage } from '../live/pages/explore-current-page';
import { RespitePage } from '../live/pages/respite-page';
import { SettingsPage } from '../live/pages/settings-page';
import { StashPage } from '../live/pages/stash-page';
import type { GameRoute } from './routes/pick-route';

export function RouteScreen(props: Readonly<{ route: GameRoute }>) {
  const route = props.route;

  return match(route.screen)
    .with('activity', () => <ActivityPage />)
    .with('avatar', () => <AvatarPage />)
    .with('avatar-create', () => <AvatarCreatePage />)
    .with('avatars', () => <AvatarsPage />)
    .with('codex', () => <CodexPanel />)
    .with('explore', () => (
      <>
        <ExplorePanel onStart={setStartNode} />
        {route.nodeID !== undefined && <ExploreNodeFocus nodeID={route.nodeID} />}
      </>
    ))
    .with('explore-current', () => <ExploreCurrentPage />)
    .with('respite', () => <RespitePage />)
    .with('settings', () => <SettingsPage />)
    .with('stash', () => <StashPage />)
    .exhaustive();
}
