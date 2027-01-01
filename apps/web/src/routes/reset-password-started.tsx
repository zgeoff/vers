import { Link, createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Brand, Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { AuthLayout } from '../components/auth-layout';
import { requireAnonymous } from '../lib/auth/require-anonymous';
import { ReturnSearchSchema } from '../lib/auth/return-search-schema';

const requireAnonymousFn = createServerFn({ method: 'GET' })
  .validator((search: unknown) => ReturnSearchSchema.parse(search))
  .handler((ctx) => requireAnonymous(ctx.data.redirect));

export const Route = createFileRoute('/reset-password-started')({
  component: ResetPasswordStarted,
  head: () => ({ meta: [{ title: 'vers | Reset Password' }] }),
  loader: (opts) => requireAnonymousFn({ data: opts.location.search }),
  validateSearch: (search) => ReturnSearchSchema.parse(search),
});

const pageInfo = css({ marginBottom: '8', textAlign: 'center' });

function ResetPasswordStarted() {
  const search = Route.useSearch();

  return (
    <AuthLayout>
      <section className={pageInfo}>
        <Link to="/">
          <Brand size="xl" />
        </Link>
        <Heading level={2}>Check your email</Heading>
        <Text>
          If an account exists with that email address, we&apos;ve sent you instructions on how to
          reset your password.
        </Text>
      </section>
      <Text>
        Can&apos;t find the email? Check your spam folder or{' '}
        <Link search={{ redirect: search.redirect }} to="/forgot-password">
          try requesting another one
        </Link>
        .
      </Text>
    </AuthLayout>
  );
}
