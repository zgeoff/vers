import { useQuery } from '@tanstack/react-query';
import { NavRail } from '@vers/game-client/navigation';
import { buildActiveAvatarQueryOptions } from '../../lib/avatar/build-active-avatar-query-options';
import { useIdleWorkerHandle } from '../../lib/idle/use-idle-worker-handle';

export function LiveNavRail() {
  const idleWorkerHandle = useIdleWorkerHandle();
  const query = useQuery(buildActiveAvatarQueryOptions());

  return (
    <NavRail
      avatarName={query.data?.name ?? null}
      hasActivity={idleWorkerHandle.activity !== undefined}
    />
  );
}
