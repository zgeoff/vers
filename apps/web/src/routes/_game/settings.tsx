import { createFileRoute } from '@tanstack/react-router';
import { SettingsScreen } from '@vers/game-client/settings';
import { AccountScreen } from '../-account/account-screen';
import { getAccountContent } from '../../lib/account/get-account-content';
import { readWithLastKnown } from '../../lib/offline/read-with-last-known';

export const Route = createFileRoute('/_game/settings')({
  component: SettingsPage,
  head: () => ({ meta: [{ title: 'vers | Settings' }] }),
  loader: async (opts) => {
    const accountContent = await readWithLastKnown(
      opts.context.queryClient,
      'account-content',
      () => getAccountContent(),
    );

    return { Content: accountContent.Renderable, has2FA: accountContent.has2FA };
  },
  staticData: { presentation: 'ambient' },
});

function SettingsPage() {
  const data = Route.useLoaderData();

  return <SettingsScreen account={<AccountScreen Content={data.Content} has2FA={data.has2FA} />} />;
}
