import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { AuthLayout } from '../components/auth-layout';
import { getHoneypotValidFrom } from '../lib/auth/get-honeypot-valid-from';
import { requireAnonymous } from '../lib/auth/require-anonymous';
import { ReturnSearchSchema } from '../lib/auth/return-search-schema';
import { ForgotPasswordForm } from './-forgot-password/forgot-password-form';

const requireAnonymousFn = createServerFn({ method: 'GET' })
  .validator((search: unknown) => ReturnSearchSchema.parse(search))
  .handler((ctx) => requireAnonymous(ctx.data.redirect));

export const Route = createFileRoute('/forgot-password')({
  component: ForgotPasswordPage,
  head: () => ({ meta: [{ title: 'vers | Forgot Password' }] }),
  loader: async (opts) => {
    await requireAnonymousFn({ data: opts.location.search });

    return { honeypotValidFrom: await getHoneypotValidFrom() };
  },
  validateSearch: (search) => ReturnSearchSchema.parse(search),
});

function ForgotPasswordPage() {
  const loaderData = Route.useLoaderData();
  const search = Route.useSearch();

  return (
    <AuthLayout>
      <ForgotPasswordForm
        honeypotValidFrom={loaderData.honeypotValidFrom}
        redirectTo={search.redirect}
      />
    </AuthLayout>
  );
}
