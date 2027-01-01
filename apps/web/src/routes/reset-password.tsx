import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import * as z from 'zod';
import { AuthLayout } from '../components/auth-layout';
import { getHoneypotValidFrom } from '../lib/auth/get-honeypot-valid-from';
import { requireResetPasswordAccess } from './-reset-password/require-reset-password-access';
import { ResetPasswordForm } from './-reset-password/reset-password-form';

// a GET carries the reset token in its address, which an error report and a log can show
const requireResetPasswordAccessFn = createServerFn({ method: 'POST' })
  .validator((search: Readonly<Record<string, unknown>>) => search)
  .handler((ctx) => requireResetPasswordAccess(ctx.data));

const ResetPasswordSearchSchema = z.object({
  email: z.string().optional(),
  redirect: z.string().optional(),
  token: z.string().optional(),
});

export const Route = createFileRoute('/reset-password')({
  component: ResetPasswordPage,
  head: () => ({ meta: [{ title: 'vers | Reset Password' }] }),
  loader: async (opts) => {
    const access = await requireResetPasswordAccessFn({ data: opts.location.search });

    return { ...access, honeypotValidFrom: await getHoneypotValidFrom() };
  },
  validateSearch: (search) => ResetPasswordSearchSchema.parse(search),
});

function ResetPasswordPage() {
  const loaderData = Route.useLoaderData();
  const search = Route.useSearch();

  return (
    <AuthLayout>
      <ResetPasswordForm
        email={loaderData.email}
        honeypotValidFrom={loaderData.honeypotValidFrom}
        redirectTo={search.redirect}
        resetToken={loaderData.resetToken}
      />
    </AuthLayout>
  );
}
