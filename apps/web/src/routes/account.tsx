import { createFileRoute } from '@tanstack/react-router';
import { AuthLayout } from '../components/auth-layout';
import { getAccountContent } from '../lib/account/get-account-content';
import { AccountScreen } from './-account/account-screen';

export const Route = createFileRoute('/account')({
  component: AccountPage,
  head: () => ({ meta: [{ title: 'vers | Account' }] }),
  loader: () => getAccountContent(),
});

function AccountPage() {
  const data = Route.useLoaderData();

  return (
    <AuthLayout>
      <AccountScreen accountID={data.accountID} Content={data.Renderable} has2FA={data.has2FA} />
    </AuthLayout>
  );
}
