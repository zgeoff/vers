import { expect, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { openWindowPort } from './open-window-port';
import type { WindowCommands } from './open-window-port';

function setupTest(send: (line: string) => Promise<void>) {
  const sent: Array<string> = [];
  const events: Array<string> = [];
  const given = Promise.withResolvers<Parameters<WindowCommands['connect']>[0]>();

  const port = openWindowPort({
    connect: (onLine) => {
      given.resolve(onLine);

      return Promise.resolve();
    },
    send: async (line) => {
      await send(line);

      sent.push(line);
    },
  });

  port.addEventListener('message', (event) => {
    events.push(`got ${String(event.data)}`);
  });

  port.addEventListener('close', () => {
    events.push('closed');
  });

  return { port, sent, events, given: given.promise };
}

test('it sends its lines in order, though the window takes longer over the first', async () => {
  const taken = Promise.withResolvers<void>();
  const ctx = setupTest((line) => (line.startsWith('{') ? taken.promise : Promise.resolve()));

  ctx.port.postMessage('one');
  ctx.port.postMessage('two');

  await ctx.given;

  const early = [...ctx.sent];

  taken.resolve();

  await waitFor(() => {
    expect(ctx.sent).toBeArrayOfSize(3);
  });

  expect({ early, sent: ctx.sent }).toStrictEqual({
    early: [],
    sent: [expect.stringContaining('page'), '"one"', '"two"'],
  });
});

test('it hands on what the program writes after it answered the hello, and closes when it ends', async () => {
  const ctx = setupTest(() => Promise.resolve());

  const give = await ctx.given;

  await waitFor(() => {
    expect(ctx.sent).toBeArrayOfSize(1);
  });

  give('"for the page before"');
  give(ctx.sent[0] ?? '');
  give('"for this page"');
  give(null);

  expect(ctx.events).toStrictEqual(['got for this page', 'closed']);
});

test('it closes when the window has no program to send to', async () => {
  const ctx = setupTest(() => Promise.reject(new Error('the program is not running')));

  await waitFor(() => {
    expect(ctx.events).toStrictEqual(['closed']);
  });
});
