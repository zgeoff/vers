import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { AuthLayout } from '../components/auth-layout';
import { getHoneypotValidFrom } from '../lib/auth/get-honeypot-valid-from';
import { requireAnonymous } from '../lib/auth/require-anonymous';
import { ReturnSearchSchema } from '../lib/auth/return-search-schema';
import { LoginForm } from './-login/login-form';

const requireAnonymousFn = createServerFn({ method: 'GET' })
  .validator((search: unknown) => ReturnSearchSchema.parse(search))
  .handler((ctx) => requireAnonymous(ctx.data.redirect));

export const Route = createFileRoute('/login')({
  component: LoginPage,
  head: () => ({ meta: [{ title: 'vers | Login' }] }),
  loader: async (opts) => {
    await requireAnonymousFn({ data: opts.location.search });

    return { honeypotValidFrom: await getHoneypotValidFrom() };
  },
  validateSearch: (search) => ReturnSearchSchema.parse(search),
});

function LoginPage() {
  const loaderData = Route.useLoaderData();
  const search = Route.useSearch();

  return (
    <AuthLayout>
      <LoginForm honeypotValidFrom={loaderData.honeypotValidFrom} redirectTo={search.redirect} />
    </AuthLayout>
  );
}
