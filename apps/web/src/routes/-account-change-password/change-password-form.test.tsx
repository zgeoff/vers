import { expect, mock, test } from 'bun:test';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeAnswerQueue } from '@zgeoff/testing/mocks';
import type { ComponentProps } from 'react';
import type { FormActionInput } from '../../lib/forms/types';
import { renderWithRouter } from '../../test-utils/render-with-router';
import { withRequestContext } from '../../test-utils/with-request-context';
import { ChangePasswordForm } from './change-password-form';
import type { ChangePasswordResult } from './types';

type VerifyStepUpAction = NonNullable<
  ComponentProps<typeof ChangePasswordForm>['verifyStepUpAction']
>;

test('it renders the password fields and submit button', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(<ChangePasswordForm />);

    const currentPasswordField = await screen.findByLabelText('Current password');

    expect(currentPasswordField).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm new password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change password' })).toBeInTheDocument();
  });
});

test('it shows a failure message and allows another try when the submission fails to send', async () => {
  const user = userEvent.setup();

  const rendered = renderWithRouter(
    <ChangePasswordForm action={() => Promise.reject(new Error('Service Unavailable'))} />,
  );

  const button = await rendered.findByRole('button', { name: 'Change password' });

  await user.click(button);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Something went wrong. Please try again.');
  expect(rendered.getByRole('button', { name: 'Change password' })).not.toBeDisabled();
});

test('it returns to the form with a failure message when the resubmission after step-up fails to send', async () => {
  const user = userEvent.setup();

  const answer = makeAnswerQueue<() => Promise<ChangePasswordResult | undefined>>([
    () =>
      Promise.resolve({
        status: 'step-up-required',
        target: 'user-1',
        transactionID: 'transaction-1',
      }),
    () => Promise.reject(new Error('Service Unavailable')),
  ]);

  const action = mock(() => answer()());

  const rendered = renderWithRouter(
    <ChangePasswordForm
      action={action}
      verifyStepUpAction={() => Promise.resolve({ status: 'verified', token: 'token-1' })}
    />,
  );

  const submitButton = await rendered.findByRole('button', { name: 'Change password' });

  await user.click(submitButton);

  const verifyButton = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(verifyButton);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Something went wrong. Please try again.');
  expect(rendered.getByRole('button', { name: 'Change password' })).not.toBeDisabled();
  expect(action).toHaveBeenCalledTimes(2);
});

test('it returns to the form with a message when the step-up transaction is gone', async () => {
  const user = userEvent.setup();

  const rendered = renderWithRouter(
    <ChangePasswordForm
      action={() =>
        Promise.resolve({
          status: 'step-up-required',
          target: 'user-1',
          transactionID: 'transaction-1',
        })
      }
      verifyStepUpAction={() => Promise.resolve({ status: 'transaction-gone' })}
    />,
  );

  const submitButton = await rendered.findByRole('button', { name: 'Change password' });

  await user.click(submitButton);

  const verifyButton = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(verifyButton);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Your verification expired. Please start again.');
  expect(rendered.getByRole('button', { name: 'Change password' })).not.toBeDisabled();
});

test('it asks for a new code and sends again when the player retries a failed resubmission', async () => {
  const user = userEvent.setup();

  const answer = makeAnswerQueue<() => Promise<ChangePasswordResult | undefined>>([
    () =>
      Promise.resolve({
        status: 'step-up-required',
        target: 'user-1',
        transactionID: 'transaction-1',
      }),
    () => Promise.reject(new Error('Service Unavailable')),
    () =>
      Promise.resolve({
        status: 'step-up-required',
        target: 'user-1',
        transactionID: 'transaction-2',
      }),
    () => Promise.resolve(undefined),
  ]);

  const action = mock((_input: FormActionInput) => answer()());

  const verifyStepUpAction = mock<VerifyStepUpAction>((input) =>
    Promise.resolve({ status: 'verified', token: `token for ${input.data.transactionID}` }),
  );

  const rendered = renderWithRouter(
    <ChangePasswordForm action={action} verifyStepUpAction={verifyStepUpAction} />,
  );

  const submitButton = await rendered.findByRole('button', { name: 'Change password' });

  await user.click(submitButton);

  const verifyButton = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(verifyButton);
  await rendered.findByRole('alert');
  await user.click(rendered.getByRole('button', { name: 'Change password' }));

  const secondVerifyButton = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(secondVerifyButton);
  await rendered.findByRole('button', { name: 'Change password' });

  expect(action.mock.calls.map(([input]) => input.data.get('stepUpToken'))).toStrictEqual([
    null,
    'token for transaction-1',
    null,
    'token for transaction-2',
  ]);

  expect(rendered.queryByRole('alert')).not.toBeInTheDocument();
});

test('it returns to the form with a message when a code spends the last step-up attempt', async () => {
  const user = userEvent.setup();

  const rendered = renderWithRouter(
    <ChangePasswordForm
      action={() =>
        Promise.resolve({
          status: 'step-up-required',
          target: 'user-1',
          transactionID: 'transaction-1',
        })
      }
      verifyStepUpAction={() => Promise.resolve({ attemptsRemaining: 0, status: 'invalid-code' })}
    />,
  );

  const submitButton = await rendered.findByRole('button', { name: 'Change password' });

  await user.click(submitButton);

  const verifyButton = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(verifyButton);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Invalid code. Please start again.');
  expect(rendered.getByRole('button', { name: 'Change password' })).not.toBeDisabled();
});
