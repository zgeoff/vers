import { expect, test } from 'bun:test';
import { findEmailVerification } from './find-email-verification';

test('it reads the code of the last email', () => {
  const found = findEmailVerification(
    [
      { subject: 'Welcome to vers', html: '', text: 'Welcome to vers. Verification code: OLD123' },
      { subject: 'Welcome again', html: '', text: 'Welcome to vers. Verification code: NEW456' },
    ],
    'any',
  );

  expect(found).toStrictEqual({ subject: 'Welcome again', code: 'NEW456', path: null });
});

test('it reads the path of the link in a reset email', () => {
  const found = findEmailVerification(
    [
      {
        subject: 'Reset your vers password',
        html: '<a href="http://127.0.0.1:4100/reset-password?email=wren%40example.test&amp;token=abc123">Reset</a>',
        text: '',
      },
    ],
    'reset-password',
  );

  expect(found).toStrictEqual({
    subject: 'Reset your vers password',
    code: null,
    path: '/reset-password?email=wren%40example.test&token=abc123',
  });
});

test('it finds nothing when no email arrived', () => {
  expect(findEmailVerification([], 'any')).toBeNull();
});

test('it finds nothing in an email that carries no code or link', () => {
  expect(
    findEmailVerification(
      [{ subject: 'Your weekly digest', html: '', text: 'Nothing new.' }],
      'any',
    ),
  ).toBeNull();
});

test('it waits out an older email of another kind', () => {
  const emails = [
    {
      subject: 'Welcome to vers — verify your account',
      html: '',
      text: 'Welcome to vers. Verification code: ABC123',
    },
  ];

  expect(findEmailVerification(emails, 'reset-password')).toBeNull();
});
