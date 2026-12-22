import { expect, spyOn, test } from 'bun:test';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SingleLineCode } from './single-line-code';

test('it copies the code to the clipboard and shows no failure', async () => {
  const user = userEvent.setup();
  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await user.click(copyIcon);

  const copied = await navigator.clipboard.readText();

  expect(copied).toBe('otpauth://totp/heron');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('it tells the player to copy by hand when the browser refuses the clipboard', async () => {
  const user = userEvent.setup();

  spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('permission denied'));

  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await user.click(copyIcon);

  const alert = await screen.findByRole('alert');

  expect(alert).toHaveTextContent('Couldn’t copy the code. Select it and copy it yourself.');
});
