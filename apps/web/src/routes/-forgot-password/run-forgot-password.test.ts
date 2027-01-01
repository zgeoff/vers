import { expect, test } from 'bun:test';
import * as db from '@vers/mock-services/db';
import invariant from 'tiny-invariant';
import { HONEYPOT_FIELD_NAME } from '../../lib/auth/honeypot-field-names';
import { buildFormData } from '../../test-utils/build-form-data';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { runForgotPassword } from './run-forgot-password';

test('it sends an already signed-in caller to the return address', async () => {
  const signedIn = await createSignedInUser();

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    runForgotPassword(buildFormData({ email: 'x@vers.test', redirectTo: '/play' })),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/play' } });
});

test('it rejects a submission with a filled-in honeypot field', async () => {
  const formData = buildFormData({ email: 'x@vers.test' });

  formData.set(HONEYPOT_FIELD_NAME, 'filled in by a bot');

  const outcome = await withRequestContext({}, () => runForgotPassword(formData));

  invariant(outcome.value instanceof Response, 'expected a Response');

  expect(outcome.value.status).toBe(400);
});

test('it reports a field error for an invalid email', async () => {
  const outcome = await withRequestContext({}, () =>
    runForgotPassword(buildFormData({ email: 'not-an-email' })),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ email: ['Email is invalid'] });
});

test('it mints a reset token for a matching account and redirects', async () => {
  const user = await db.userCollection.create({ email: 'forgot-password-existing@vers.test' });

  const promise = withRequestContext({}, () =>
    runForgotPassword(buildFormData({ email: 'forgot-password-existing@vers.test' })),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/reset-password-started' } });

  const updated = db.userCollection.findFirst((query) => query.where({ id: user.id }));

  expect(updated?.passwordResetToken).toBeString();

  const resetPasswordEmail = db.sentEmailCollection.findFirst((query) =>
    query.where({
      payload: { to: 'forgot-password-existing@vers.test' },
      template: 'send-reset-password',
    }),
  );

  expect(resetPasswordEmail?.payload).toStrictEqual({
    resetURL: `https://vers.test/reset-password?${new URLSearchParams({ email: 'forgot-password-existing@vers.test', token: updated?.passwordResetToken ?? '' }).toString()}`,
    to: 'forgot-password-existing@vers.test',
  });
});

test('it puts the return address on the emailed link and on the next page', async () => {
  const user = await db.userCollection.create({ email: 'forgot-password-play@vers.test' });

  const promise = withRequestContext({}, () =>
    runForgotPassword(
      buildFormData({ email: 'forgot-password-play@vers.test', redirectTo: '/play' }),
    ),
  );

  await expect(promise).rejects.toMatchObject({
    options: { href: '/reset-password-started?redirect=%2Fplay' },
  });

  const updated = db.userCollection.findFirst((query) => query.where({ id: user.id }));

  const email = db.sentEmailCollection.findFirst((query) =>
    query.where({
      payload: { to: 'forgot-password-play@vers.test' },
      template: 'send-reset-password',
    }),
  );

  expect(email?.payload).toStrictEqual({
    resetURL: `https://vers.test/reset-password?${new URLSearchParams({ email: 'forgot-password-play@vers.test', token: updated?.passwordResetToken ?? '', redirect: '/play' }).toString()}`,
    to: 'forgot-password-play@vers.test',
  });
});

test('it redirects the same way for an email with no matching account', async () => {
  const promise = withRequestContext({}, () =>
    runForgotPassword(buildFormData({ email: 'forgot-password-unknown@vers.test' })),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/reset-password-started' } });

  expect(
    db.sentEmailCollection.findFirst((query) =>
      query.where({
        payload: { to: 'forgot-password-unknown@vers.test' },
        template: 'send-reset-password',
      }),
    ),
  ).toBeUndefined();
});
