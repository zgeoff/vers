import { isDefinedError } from '@orpc/client';
import { useQuery } from '@tanstack/react-query';
import { RespitePanel } from '@vers/game-client/respite';
import { findActiveAvatar } from '../../lib/avatar/find-active-avatar';
import type { OrpcQueryUtils } from '../../lib/rpc/orpc';

interface RespiteScreenProps {
  readonly orpc: OrpcQueryUtils;
}

export function RespiteScreen(props: RespiteScreenProps) {
  const query = useQuery(props.orpc.avatar.getAvatars.queryOptions({ input: {} }));

  if (query.isPending) {
    return <RespitePanel state={{ kind: 'loading' }} />;
  }

  if (query.error) {
    const message = isDefinedError(query.error) ? query.error.message : 'Something went wrong';

    return <RespitePanel state={{ kind: 'failed', message }} />;
  }

  if (findActiveAvatar(query.data) !== null) {
    return <RespitePanel state={{ kind: 'ready' }} />;
  }

  // no avatars at all → forge one; avatars but no selection (the active one was deleted, or the
  // cached roster went stale) → the roster, where an existing avatar can be picked
  return (
    <RespitePanel
      state={{ kind: query.data.avatars.length === 0 ? 'no-avatars' : 'none-chosen' }}
    />
  );
}
