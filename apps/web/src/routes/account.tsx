import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { AuthLayout } from '../components/auth-layout';
import { getAccountContent } from '../lib/account/get-account-content';
import { requireAuth } from '../lib/auth/require-auth';
import { AccountScreen } from './-account/account-screen';

const requireAuthFn = createServerFn({ method: 'GET' }).handler(async () => {
  await requireAuth();
});

export const Route = createFileRoute('/account')({
  component: AccountPage,
  head: () => ({ meta: [{ title: 'vers | Account' }] }),
  loader: async () => {
    await requireAuthFn();

    return getAccountContent();
  },
});

function AccountPage() {
  const data = Route.useLoaderData();

  return (
    <AuthLayout>
      <AccountScreen accountID={data.accountID} Content={data.Renderable} has2FA={data.has2FA} />
    </AuthLayout>
  );
}
