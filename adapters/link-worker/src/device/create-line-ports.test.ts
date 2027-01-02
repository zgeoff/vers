import { expect, test } from 'bun:test';
import { createLinePorts } from './create-line-ports';
import type { LinkPort } from './types';

function setupTest() {
  const events: Array<string> = [];
  const far = createLinePorts(() => {});

  const near = createLinePorts((line) => {
    far.receive(line);
  });

  const listen = (name: string, port: LinkPort) => {
    port.addEventListener('message', (event) => {
      events.push(`${name} got ${String(event.data)}`);
    });

    port.addEventListener('close', () => {
      events.push(`${name} closed`);
    });
  };

  return { events, near, far, listen };
}

test('it keeps the calls of the app apart from those of the device', () => {
  const ctx = setupTest();

  ctx.listen('device', ctx.far);
  ctx.listen('app', ctx.far.app);
  ctx.near.postMessage('play');
  ctx.near.app.postMessage('sign in');

  expect(ctx.events).toStrictEqual(['device got play', 'app got sign in']);
});

test('it closes both on a line that either cannot read', () => {
  const ctx = setupTest();

  ctx.listen('device', ctx.far);
  ctx.listen('app', ctx.far.app);
  ctx.far.receive('@not a line');

  expect(ctx.events).toIncludeSameMembers(['device closed', 'app closed']);
});

test('it keeps what came before anything listened', () => {
  const ctx = setupTest();

  ctx.near.postMessage('one');
  ctx.near.postMessage('two');
  ctx.listen('device', ctx.far);

  expect(ctx.events).toStrictEqual(['device got one', 'device got two']);
});
