import { expect, mock, test } from 'bun:test';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithRouter } from '../test-utils/render-with-router';
import { withRequestContext } from '../test-utils/with-request-context';
import { StepUpChallengeForm } from './step-up-challenge-form';

test('it renders the code entry field and submit button', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(
      <StepUpChallengeForm
        action="ChangeEmail"
        target="user-1"
        transactionID="transaction-1"
        onTransactionGone={() => {}}
        onVerified={() => {}}
      />,
    );

    const otpInput = await screen.findByTestId('otp-input');

    expect(otpInput).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verify' })).toBeInTheDocument();
  });
});

test('it shows a failure message and allows another try when the code check fails to send', async () => {
  const user = userEvent.setup();
  const onVerified = mock(() => {});

  const rendered = renderWithRouter(
    <StepUpChallengeForm
      action="ChangeEmail"
      target="user-1"
      transactionID="transaction-1"
      verifyAction={() => Promise.reject(new Error('Service Unavailable'))}
      onTransactionGone={() => {}}
      onVerified={onVerified}
    />,
  );

  const button = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(button);

  const message = await rendered.findByText('Something went wrong. Please try again.');

  expect(message).toBeInTheDocument();
  expect(rendered.getByRole('button', { name: 'Verify' })).not.toBeDisabled();
  expect(onVerified).not.toHaveBeenCalled();
});

test('it asks for a new code and shows the attempts left when the code was already used', async () => {
  const user = userEvent.setup();

  const rendered = renderWithRouter(
    <StepUpChallengeForm
      action="ChangeEmail"
      target="user-1"
      transactionID="transaction-1"
      verifyAction={() => Promise.resolve({ attemptsRemaining: 4, status: 'code-already-used' })}
      onTransactionGone={() => {}}
      onVerified={() => {}}
    />,
  );

  const button = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(button);

  const message = await rendered.findByText(
    'That code was already used. Wait for your authenticator app to show a new one. 4 attempt(s) remaining.',
  );

  expect(message).toBeInTheDocument();
});

test.each([
  { message: 'That code was already used. Please start again.', status: 'code-already-used' },
  { message: 'Invalid code. Please start again.', status: 'invalid-code' },
] as const)(
  'it ends the challenge when the last attempt goes on a code with status $status',
  async (row) => {
    const user = userEvent.setup();
    const onTransactionGone = mock((_message: string) => {});

    const rendered = renderWithRouter(
      <StepUpChallengeForm
        action="ChangeEmail"
        target="user-1"
        transactionID="transaction-1"
        verifyAction={() => Promise.resolve({ attemptsRemaining: 0, status: row.status })}
        onTransactionGone={onTransactionGone}
        onVerified={() => {}}
      />,
    );

    const button = await rendered.findByRole('button', { name: 'Verify' });

    await user.click(button);

    expect(onTransactionGone).toHaveBeenCalledExactlyOnceWith(row.message);
  },
);
