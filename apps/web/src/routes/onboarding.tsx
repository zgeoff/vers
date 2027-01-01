import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { AuthLayout } from '../components/auth-layout';
import { getHoneypotValidFrom } from '../lib/auth/get-honeypot-valid-from';
import { ReturnSearchSchema } from '../lib/auth/return-search-schema';
import { OnboardingForm } from './-onboarding/onboarding-form';
import { requireOnboardingSession } from './-onboarding/require-onboarding-session';

const requireOnboardingSessionFn = createServerFn({ method: 'GET' })
  .validator((search: unknown) => ReturnSearchSchema.parse(search))
  .handler((ctx) => requireOnboardingSession({ redirectTo: ctx.data.redirect }));

export const Route = createFileRoute('/onboarding')({
  component: OnboardingPage,
  head: () => ({ meta: [{ title: 'vers | Onboarding' }] }),
  loader: async (opts) => {
    await requireOnboardingSessionFn({ data: opts.location.search });

    return { honeypotValidFrom: await getHoneypotValidFrom() };
  },
  validateSearch: (search) => ReturnSearchSchema.parse(search),
});

function OnboardingPage() {
  const loaderData = Route.useLoaderData();
  const search = Route.useSearch();

  return (
    <AuthLayout>
      <OnboardingForm
        honeypotValidFrom={loaderData.honeypotValidFrom}
        redirectTo={search.redirect}
      />
    </AuthLayout>
  );
}
