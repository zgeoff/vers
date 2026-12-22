import { expect, spyOn, test } from 'bun:test';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeAnswerQueue } from '@zgeoff/testing/mocks';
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

test('it shows no failure when an earlier copy fails after the latest one succeeds', async () => {
  const user = userEvent.setup();
  const first = Promise.withResolvers<void>();

  spyOn(navigator.clipboard, 'writeText').mockImplementation(
    makeAnswerQueue([first.promise, Promise.resolve()]),
  );

  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await user.click(copyIcon);
  await user.click(copyIcon);

  // the awaited act runs the pending promise callbacks, so a late failure would be on the page
  await act(async () => {
    first.reject(new Error('permission denied'));

    await Promise.allSettled([first.promise]);
  });

  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('it removes the failure when the player copies again', async () => {
  const user = userEvent.setup();
  const first = Promise.withResolvers<void>();

  spyOn(navigator.clipboard, 'writeText').mockImplementation(
    makeAnswerQueue([first.promise, Promise.resolve()]),
  );

  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await user.click(copyIcon);

  first.reject(new Error('permission denied'));

  await screen.findByRole('alert');
  await user.click(copyIcon);

  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
