import { createFileRoute, useMatches } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { resolveFlags } from '@vers/flags';
import { SatelliteStack } from '@vers/game-client/scene';
import { requireAuth } from '../lib/auth/require-auth';
import { readWithLastKnown } from '../lib/offline/read-with-last-known';
import { readQADebugHookAccess } from '../lib/qa/read-qa-debug-hook-access';
import { GameOutlet } from '../shared/game-outlet';
import { RouterAddress } from '../shared/router-address';
import { AmbientSheet } from './-game/ambient-sheet';
import { GameAssetPreload } from './-game/game-asset-preload';
import { GameCanvasMount } from './-game/game-canvas-mount';
import { GameErrorScreen } from './-game/game-error-screen';
import { GameSimulationMount } from './-game/game-simulation-mount';
import { JournalFailureNotice } from './-game/journal-failure-notice';
import { LiveNavRail } from './-game/live-nav-rail';
import { PlayingElsewhereNotice } from './-game/playing-elsewhere-notice';
import { QADebugHookMount } from './-game/qa-debug-hook-mount';
import { QASpeedBadge } from './-game/qa-speed-badge';
import { SaveStatusLine } from './-game/save-status-line';
import { SceneStateSync } from './-game/scene-state-sync';
import { WelcomeBackModal } from './-game/welcome-back-modal';
import { WriterContentionNotice } from './-game/writer-contention-notice';

const requireAuthFn = createServerFn({ method: 'GET' }).handler(async () => {
  await requireAuth();

  return null;
});

const resolveFlagsFn = createServerFn({ method: 'GET' }).handler(() => resolveFlags());

const readQADebugHookAccessFn = createServerFn({ method: 'GET' }).handler(() =>
  readQADebugHookAccess(),
);

export const Route = createFileRoute('/_game')({
  beforeLoad: async (opts) => ({
    flags: await readWithLastKnown(opts.context.queryClient, 'flags', () => resolveFlagsFn()),
  }),
  // the error screen ships in the layout's chunk, which a rendered game has loaded, so an offline
  // failure renders it with no fetch; preloading a separate chunk remounts the mounted layout
  codeSplitGroupings: [['component', 'errorComponent']],
  component: GameLayout,
  errorComponent: GameErrorScreen,
  loader: async (opts) => {
    const queryClient = opts.context.queryClient;

    const [, qaDebugHook] = await Promise.all([
      readWithLastKnown(queryClient, 'auth', () => requireAuthFn()),
      readWithLastKnown(queryClient, 'qa-debug-hook', () => readQADebugHookAccessFn()),
    ]);

    return { qaDebugHook };
  },
});

function GameLayout() {
  const matches = useMatches();
  const routeContext = Route.useRouteContext();
  const loaderData = Route.useLoaderData();

  // Deepest declaration wins, matching the route-to-store fold; read straight from matches so the
  // wrapper never trails the store's effect-driven update across an ambient↔focus navigation.
  const presentation = matches.findLast((match) => match.staticData.presentation !== undefined)
    ?.staticData.presentation;

  return (
    <RouterAddress>
      <GameCanvasMount gameRenderer={routeContext.flags['game-renderer']} />
      <SatelliteStack />
      <SceneStateSync />
      <GameSimulationMount />
      <QADebugHookMount qaAccount={loaderData.qaDebugHook} />
      <QASpeedBadge />
      <WelcomeBackModal />
      <PlayingElsewhereNotice />
      <WriterContentionNotice />
      <JournalFailureNotice />
      <SaveStatusLine />
      <LiveNavRail />
      <GameAssetPreload />
      <GameOutlet {...(presentation === 'ambient' && { sheet: AmbientSheet })} />
    </RouterAddress>
  );
}
