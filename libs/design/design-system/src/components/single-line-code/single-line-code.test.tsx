import { expect, mock, onTestFinished, test } from 'bun:test';
import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeAnswerQueue } from '@zgeoff/testing/mocks';
import { SingleLineCode } from './single-line-code';

function setupTest() {
  return { user: userEvent.setup() };
}

test('it copies the code to the clipboard and shows no failure', async () => {
  const ctx = setupTest();
  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await ctx.user.click(copyIcon);

  const copied = await navigator.clipboard.readText();

  expect(copied).toBe('otpauth://totp/heron');
  expect(rendered.queryByRole('alert')).toBeNull();
});

test('it tells the player to copy by hand when the browser refuses the clipboard', async () => {
  const ctx = setupTest();

  // defined after userEvent.setup(), which installs a clipboard of its own that never refuses
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: mock(() => Promise.reject(new Error('permission denied'))),
    },
  });

  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await ctx.user.click(copyIcon);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Couldn’t copy the code. Select it and copy it yourself.');
});

test('it shows the failure below the code', async () => {
  const ctx = setupTest();

  // defined after userEvent.setup(), which installs a clipboard of its own that never refuses
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: mock(() => Promise.reject(new Error('permission denied'))),
    },
  });

  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await ctx.user.click(copyIcon);

  const alert = await rendered.findByRole('alert');

  const code = rendered.getByText('otpauth://totp/heron');

  expect(code.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test('it tells the player to copy by hand when the browser has no clipboard', async () => {
  const ctx = setupTest();

  // defined after userEvent.setup(), which installs a clipboard of its own that never refuses
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });

  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await ctx.user.click(copyIcon);

  const alert = await rendered.findByRole('alert');

  expect(alert).toHaveTextContent('Couldn’t copy the code. Select it and copy it yourself.');
});

test('it shows no failure when an earlier copy fails after the latest one succeeds', async () => {
  const ctx = setupTest();
  const first = Promise.withResolvers<void>();

  // defined after userEvent.setup(), which installs a clipboard of its own that never refuses
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: makeAnswerQueue([first.promise, Promise.resolve()]),
    },
  });

  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await ctx.user.click(copyIcon);
  await ctx.user.click(copyIcon);

  // the awaited act runs the pending promise callbacks, so a late failure would be on the page
  await act(async () => {
    first.reject(new Error('permission denied'));

    await Promise.allSettled([first.promise]);
  });

  expect(rendered.queryByRole('alert')).toBeNull();
});

test('it removes the failure when the player copies again', async () => {
  const ctx = setupTest();
  const first = Promise.withResolvers<void>();

  // defined after userEvent.setup(), which installs a clipboard of its own that never refuses
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: makeAnswerQueue([first.promise, Promise.resolve()]),
    },
  });

  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  const rendered = render(<SingleLineCode>otpauth://totp/heron</SingleLineCode>);
  const copyIcon = rendered.container.querySelector('svg')!;

  await ctx.user.click(copyIcon);

  first.reject(new Error('permission denied'));

  await rendered.findByRole('alert');
  await ctx.user.click(copyIcon);

  expect(rendered.queryByRole('alert')).toBeNull();
});
