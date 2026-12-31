import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { AuthLayout } from '../components/auth-layout';
import { requireAuth } from '../lib/auth/require-auth';
import { playerAccountsClient } from '../lib/rpc/clients/player-accounts-client';
import { AppSignInPanel } from './-app-sign-in/app-sign-in-panel';
import { AppSignInSearchSchema } from './-app-sign-in/app-sign-in-search-schema';

const requireAppSignInFn = createServerFn({ method: 'GET' }).handler(async () => {
  if (playerAccountsClient === null) {
    throw notFound();
  }

  await requireAuth();
});

export const Route = createFileRoute('/app-sign-in')({
  component: AppSignInPage,
  head: () => ({ meta: [{ title: 'vers | Sign in to the app' }] }),
  loader: () => requireAppSignInFn(),
  validateSearch: (search) => AppSignInSearchSchema.parse(search),
});

function AppSignInPage() {
  const search = Route.useSearch();

  return (
    <AuthLayout>
      <AppSignInPanel search={search} />
    </AuthLayout>
  );
}
