import { expect, test } from 'bun:test';
import { readBoundedBody } from './read-bounded-body';

test('it reads a body of exactly the limit, with a character split between two chunks', async () => {
  const bytes = new TextEncoder().encode('é');

  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(bytes.slice(0, 1));
      controller.enqueue(bytes.slice(1));
      controller.close();
    },
  });

  const request = new Request('https://vers.test/', { method: 'POST', body });

  await expect(readBoundedBody(request, 2)).resolves.toBe('é');
});

test('it reads a request with no body as empty', async () => {
  const request = new Request('https://vers.test/', { method: 'POST' });

  await expect(readBoundedBody(request, 0)).resolves.toBe('');
});

test('it refuses a longer declared length before it reads anything', async () => {
  let pulls = 0;

  const body = new ReadableStream<Uint8Array>(
    {
      pull: (controller) => {
        pulls += 1;

        controller.close();
      },
    },
    { highWaterMark: 0 },
  );

  const headers = { 'content-length': '3' };

  const request = new Request('https://vers.test/', { method: 'POST', headers, body });

  const text = await readBoundedBody(request, 2);

  expect([text, pulls]).toStrictEqual([null, 0]);
});

test('it stops an endless body with no declared length once it passes the limit', async () => {
  const body = new ReadableStream<Uint8Array>({
    pull: (controller) => {
      controller.enqueue(new Uint8Array(1024));
    },
  });

  const request = new Request('https://vers.test/', { method: 'POST', body });

  await expect(readBoundedBody(request, 4096)).resolves.toBeNull();
});
