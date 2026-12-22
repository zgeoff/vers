import { expect, mock, test } from 'bun:test';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithRouter } from '../../test-utils/render-with-router';
import { withRequestContext } from '../../test-utils/with-request-context';
import { ChangeEmailForm } from './change-email-form';

test('it renders the new-email field and submit button', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(<ChangeEmailForm />);

    const emailField = await screen.findByLabelText('New email address');

    expect(emailField).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change email' })).toBeInTheDocument();
  });
});

test('it shows a failure message and allows another try when the submission fails to send', async () => {
  const user = userEvent.setup();

  const rendered = renderWithRouter(
    <ChangeEmailForm action={() => Promise.reject(new Error('Service Unavailable'))} />,
  );

  const button = await rendered.findByRole('button', { name: 'Change email' });

  await user.click(button);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Something went wrong. Please try again.');
  expect(rendered.getByRole('button', { name: 'Change email' })).not.toBeDisabled();
});

test('it returns to the form with a failure message when the resubmission after step-up fails to send', async () => {
  const user = userEvent.setup();

  const action = mock()
    .mockResolvedValueOnce({
      status: 'step-up-required',
      target: 'user-1',
      transactionID: 'transaction-1',
    })
    .mockRejectedValueOnce(new Error('Service Unavailable'));

  const rendered = renderWithRouter(
    <ChangeEmailForm
      action={action}
      verifyStepUpAction={() => Promise.resolve({ status: 'verified', token: 'token-1' })}
    />,
  );

  const submitButton = await rendered.findByRole('button', { name: 'Change email' });

  await user.click(submitButton);

  const verifyButton = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(verifyButton);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Something went wrong. Please try again.');
  expect(rendered.getByRole('button', { name: 'Change email' })).not.toBeDisabled();
  expect(action).toHaveBeenCalledTimes(2);
});

test('it returns to the form with a message when the step-up transaction is gone', async () => {
  const user = userEvent.setup();

  const rendered = renderWithRouter(
    <ChangeEmailForm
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

  const submitButton = await rendered.findByRole('button', { name: 'Change email' });

  await user.click(submitButton);

  const verifyButton = await rendered.findByRole('button', { name: 'Verify' });

  await user.click(verifyButton);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Your verification expired. Please start again.');
  expect(rendered.getByRole('button', { name: 'Change email' })).not.toBeDisabled();
});
