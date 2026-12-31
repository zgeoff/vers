import { useQuery } from '@tanstack/react-query';
import { useRouteContext, useRouterState } from '@tanstack/react-router';
import { NavRail } from '@vers/game-client/navigation';
import { buildActiveAvatarQueryOptions } from '../../lib/avatar/build-active-avatar-query-options';
import { useIdleWorkerHandle } from '../../lib/idle/use-idle-worker-handle';

export function LiveNavRail() {
  const routeContext = useRouteContext({ from: '/_game' });
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const idleWorkerHandle = useIdleWorkerHandle();
  const query = useQuery(buildActiveAvatarQueryOptions());

  return (
    <NavRail
      avatarName={query.data?.name ?? null}
      hasActivity={idleWorkerHandle.activity !== undefined}
      hasMarket={routeContext.flags.market === true}
      pathname={pathname}
    />
  );
}
