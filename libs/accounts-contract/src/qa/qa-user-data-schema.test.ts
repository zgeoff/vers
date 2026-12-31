import { expect, test } from 'bun:test';
import { QAUserDataSchema } from './qa-user-data-schema';

test('it accepts a user with a two-factor setup', () => {
  const user = { id: 'user_1', twoFactor: { secret: 'JBSWY3DP', uri: 'otpauth://totp/vers' } };

  expect(QAUserDataSchema.parse(user)).toStrictEqual(user);
});

test('it rejects a user that leaves out whether it has two-factor sign-in', () => {
  expect(QAUserDataSchema.safeParse({ id: 'user_1' }).success).toBeFalse();
});
