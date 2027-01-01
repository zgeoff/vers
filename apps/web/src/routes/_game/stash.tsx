import { createFileRoute } from '@tanstack/react-router';
import { ScreenLayout } from '@vers/game-client/layout';
import { requireActiveAvatarOrLastKnown } from '../../lib/avatar/require-active-avatar-or-last-known';

export const Route = createFileRoute('/_game/stash')({
  component: StashPage,
  head: () => ({ meta: [{ title: 'vers | Stash' }] }),
  loader: (opts) => requireActiveAvatarOrLastKnown(opts.context.queryClient),
  staticData: { presentation: 'ambient' },
});

function StashPage() {
  return <ScreenLayout title="Stash">{null}</ScreenLayout>;
}
