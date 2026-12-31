import { expect, test } from 'bun:test';
import { acceptProgramPages } from './accept-program-pages';
import { openProgramPort } from './open-program-port';
import type { LinkPort } from './types';

function setupTest() {
  const ports: Array<LinkPort> = [];
  const events: Array<string> = [];

  // the window hands every line of the program to the page that it shows now
  let shown: { readonly receive: (line: string) => void } | null = null;
  const unread: Array<string> = [];

  const pages = acceptProgramPages(
    (line) => {
      unread.push(line);
    },
    (port) => {
      const name = `page ${ports.length + 1}`;

      ports.push(port);

      port.addEventListener('message', (event) => {
        events.push(`${name} called ${String(event.data)}`);
      });

      port.addEventListener('close', () => {
        events.push(`${name} closed`);
      });
    },
  );

  return {
    events,
    ports,
    pages,
    readLines: () => {
      for (const line of unread.splice(0)) {
        shown?.receive(line);
      }
    },
    openPage: (name: string) => {
      const port = openProgramPort(pages.receive);

      port.addEventListener('message', (event) => {
        events.push(`${name} got ${String(event.data)}`);
      });

      shown = port;

      return port;
    },
  };
}

test('it serves the page after a reload, which gets nothing meant for the page before', () => {
  const ctx = setupTest();
  const first = ctx.openPage('first');

  ctx.readLines();
  first.postMessage('one');

  // the program answers the first page, and the window reloads before that line arrives
  ctx.ports[0]?.postMessage('for the first');
  const second = ctx.openPage('second');

  second.postMessage('two');
  ctx.ports[1]?.postMessage('for the second');
  ctx.readLines();

  expect(ctx.events).toStrictEqual([
    'page 1 called one',
    'page 1 closed',
    'page 2 called two',
    'second got for the second',
  ]);
});

test('it closes the page when the window is gone', () => {
  const ctx = setupTest();

  ctx.openPage('first');
  ctx.pages.close();

  expect(ctx.events).toStrictEqual(['page 1 closed']);
});
