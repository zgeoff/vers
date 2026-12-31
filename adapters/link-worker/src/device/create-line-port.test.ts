import { expect, test } from 'bun:test';
import { createLinePort } from './create-line-port';

test('it carries bytes over lines', () => {
  const received: Array<unknown> = [];
  const target = createLinePort(() => {});

  const source = createLinePort((line) => {
    target.receive(line);
  });

  target.addEventListener('message', (event) => {
    received.push(event.data);
  });

  source.postMessage(new Uint8Array([0, 10, 255]));

  expect(received).toStrictEqual([new Uint8Array([0, 10, 255])]);
});

test.each([['"cut sh'], ['a line of a log'], ['["not base64!"]']])(
  'it closes on a line that it cannot read, and takes no line after it: %s',
  (line) => {
    const events: Array<unknown> = [];
    const port = createLinePort(() => {});

    port.addEventListener('message', (event) => {
      events.push(event.data);
    });

    port.addEventListener('close', () => {
      events.push('closed');
    });

    port.receive('"first"');
    port.receive(line);
    port.receive('"late"');

    expect(events).toStrictEqual(['first', 'closed']);
  },
);
