import { expect, mock, test } from 'bun:test';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildDeferred } from '../../test-utils/build-deferred';
import { renderWithRouter } from '../../test-utils/render-with-router';
import { withRequestContext } from '../../test-utils/with-request-context';
import { LoginForm } from './login-form';

test('it shows a form-level error message', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(
      <LoginForm
        honeypotValidFrom="1700000000000"
        lastResult={{ error: { '': ['Invalid email or password'] }, status: 'error' }}
      />,
    );

    const alert = await screen.findByRole('alert');

    expect(alert).toHaveTextContent('Invalid email or password');
  });
});

test('it shows the error for each invalid field', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(
      <LoginForm
        honeypotValidFrom="1700000000000"
        lastResult={{
          error: { email: ['Email is invalid'], password: ['Password must be 8+ characters'] },
          status: 'error',
        }}
      />,
    );

    const emailError = await screen.findByText('Email is invalid');

    expect(emailError).toBeInTheDocument();
    expect(screen.getByText('Password must be 8+ characters')).toBeInTheDocument();
  });
});

test('it shows a generic failure message when the server rejects the submission', async () => {
  const user = userEvent.setup();

  await withRequestContext({}, async () => {
    renderWithRouter(
      <LoginForm
        action={() => Promise.resolve(new Response(null, { status: 400 }))}
        honeypotValidFrom="1700000000000"
      />,
    );

    const emailInput = await screen.findByLabelText('Email');

    await user.type(emailInput, 'player@vers.test');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Login' }));

    const alert = await screen.findByRole('alert');

    expect(alert).toHaveTextContent('Something went wrong. Please try again.');
  });
});

test('it disables the submit button while the login request is pending', async () => {
  const user = userEvent.setup();
  const deferred = buildDeferred<undefined>();
  const gatedAction = mock(() => deferred.promise);

  await withRequestContext({}, async () => {
    renderWithRouter(<LoginForm action={gatedAction} honeypotValidFrom="1700000000000" />);

    const emailInput = await screen.findByLabelText('Email');

    await user.type(emailInput, 'player@vers.test');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Login' }));

    expect(screen.getByRole('button', { name: 'Login' })).toBeDisabled();

    await deferred.release(undefined);

    expect(screen.getByRole('button', { name: 'Login' })).not.toBeDisabled();
  });
});

test('it links to signup and forgot password', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(<LoginForm honeypotValidFrom="1700000000000" />);

    const signupLink = await screen.findByRole('link', { name: 'Create an account' });

    expect(signupLink).toHaveAttribute('href', '/signup');

    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });
});

test('it hands the return address on to signup and forgot password', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(<LoginForm honeypotValidFrom="1700000000000" redirectTo="/play" />);

    const signupLink = await screen.findByRole('link', { name: 'Create an account' });

    expect(signupLink).toHaveAttribute('href', '/signup?redirect=%2Fplay');

    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password?redirect=%2Fplay',
    );
  });
});

test('it renders the redirect target as a hidden field', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(<LoginForm honeypotValidFrom="1700000000000" redirectTo="/nexus" />);

    const hiddenInput = await waitFor(() => {
      const input = document.querySelector<HTMLInputElement>('input[name="redirectTo"]');

      if (input === null) {
        throw new Error('expected the hidden redirectTo input to be present');
      }

      return input;
    });

    expect(hiddenInput.value).toBe('/nexus');
  });
});

test('it declares a POST submit so a pre-hydration fallback never puts credentials in the URL', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(<LoginForm honeypotValidFrom="1700000000000" />);

    const form = await waitFor(() => {
      const element = document.querySelector('form');

      if (element === null) {
        throw new Error('expected the login form to be present');
      }

      return element;
    });

    expect(form).toHaveAttribute('method', 'post');
  });
});
