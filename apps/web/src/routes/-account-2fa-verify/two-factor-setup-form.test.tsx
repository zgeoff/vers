import { expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithRouter } from '../../test-utils/render-with-router';
import { withRequestContext } from '../../test-utils/with-request-context';
import { TwoFactorSetupForm } from './two-factor-setup-form';

test('it renders the QR code, manual entry code, and code field', async () => {
  await withRequestContext({}, async () => {
    renderWithRouter(
      <TwoFactorSetupForm
        otpURI="otpauth://totp/vers:user-1?secret=JBSWY3DPEHPK3PXP&issuer=vers"
        qrCodeDataURL="data:image/png;base64,abc123"
        target="user-1"
      />,
    );

    const otpInput = await screen.findByTestId('otp-input');

    expect(otpInput).toBeInTheDocument();

    expect(screen.getByAltText('QR code for 2FA setup')).toHaveAttribute(
      'src',
      'data:image/png;base64,abc123',
    );

    expect(
      screen.getByText('otpauth://totp/vers:user-1?secret=JBSWY3DPEHPK3PXP&issuer=vers'),
    ).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Enable 2FA' })).toBeInTheDocument();
  });
});

test('it shows a failure message and allows another try when the setup code fails to send', async () => {
  const user = userEvent.setup();

  const rendered = renderWithRouter(
    <TwoFactorSetupForm
      action={() => Promise.reject(new Error('Service Unavailable'))}
      otpURI="otpauth://totp/vers:user-1?secret=JBSWY3DPEHPK3PXP&issuer=vers"
      qrCodeDataURL="data:image/png;base64,abc123"
      target="user-1"
    />,
  );

  const button = await rendered.findByRole('button', { name: 'Enable 2FA' });

  await user.click(button);

  const message = await rendered.findByText('Something went wrong. Please try again.');

  expect(message).toBeInTheDocument();
  expect(rendered.getByRole('button', { name: 'Enable 2FA' })).not.toBeDisabled();
});
