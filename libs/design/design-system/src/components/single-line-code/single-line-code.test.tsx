import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SingleLineCode } from './single-line-code';

test('it copies the code to the clipboard', async () => {
  const user = userEvent.setup();
  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await user.click(copyIcon);

  const copied = await navigator.clipboard.readText();

  expect(copied).toBe('otpauth://totp/heron');
});
