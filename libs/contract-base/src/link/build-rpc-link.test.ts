import { expect, onTestFinished, test } from 'bun:test';
import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { oc } from '@orpc/contract';
import * as z from 'zod';
import { buildRPCLink } from './build-rpc-link';

function setupTest() {
  const contract = {
    readNote: oc.input(z.object({ id: z.string() })).output(z.object({ title: z.string() })),
  };

  const startClient = (respond: (request: Request) => Response) => {
    const server = Bun.serve({ fetch: respond, hostname: '127.0.0.1', port: 0 });

    onTestFinished(() => server.stop(true));

    const client: RouterContractClient<typeof contract> = createORPCClient(
      buildRPCLink({
        fetch: (url, init) => fetch(url, init),
        origin: server.url.origin,
        url: '/rpc',
      }),
    );

    return client;
  };

  return { startClient };
}

test('it rejects a redirect instead of following it', async () => {
  const ctx = setupTest();
  const paths: Array<string> = [];

  const client = ctx.startClient((request) => {
    const path = new URL(request.url).pathname;

    paths.push(path);

    return path === '/rpc/readNote'
      ? new Response(null, { headers: { location: '/elsewhere' }, status: 302 })
      : Response.json({ json: { title: 'Followed' } });
  });

  await expect(client.readNote({ id: 'note_1' })).rejects.toThrowWithMessage(Error, /redirect/u);

  expect(paths).toStrictEqual(['/rpc/readNote']);
});

test.each([
  { code: 'TOO_MANY_REQUESTS', status: 429 },
  { code: 'SERVICE_UNAVAILABLE', status: 503 },
  { code: 'MALFORMED_ORPC_ERROR_RESPONSE', status: 530 },
])('it names a plain $status refusal $code', async (row) => {
  const ctx = setupTest();
  const client = ctx.startClient(() => new Response('refused', { status: row.status }));

  await expect(client.readNote({ id: 'note_1' })).rejects.toMatchObject({
    code: row.code,
    data: { status: row.status },
    defined: false,
  });
});

test('it answers a caller interceptor with the redirect itself, so a retry never resends it', async () => {
  const statuses: Array<number> = [];
  const contract = { ping: oc.output(z.object({ pong: z.boolean() })) };

  const link = buildRPCLink({
    fetch: () => Promise.resolve(new Response(null, { status: 302 })),
    origin: 'http://link.test',
    transportInterceptors: [
      async (call) => {
        const response = await call.next();

        statuses.push(response.status);

        return response;
      },
    ],
    url: '/rpc',
  });

  const client: RouterContractClient<typeof contract> = createORPCClient(link);

  await expect(client.ping()).rejects.toThrowWithMessage(Error, /redirect/u);

  expect(statuses).toStrictEqual([302]);
});

test('it rejects the opaque answer a browser gives for a redirect', async () => {
  const contract = { ping: oc.output(z.object({ pong: z.boolean() })) };

  const link = buildRPCLink({
    fetch: () => Promise.resolve(Response.error()),
    origin: 'http://link.test',
    url: '/rpc',
  });

  const client: RouterContractClient<typeof contract> = createORPCClient(link);

  await expect(client.ping()).rejects.toMatchObject({ code: 'MALFORMED_ORPC_ERROR_RESPONSE' });
});

test.each(['text/html', 'text/plain; profile=json'])(
  'it rejects a success that carries %s instead of an oRPC answer',
  async (contentType) => {
    const ctx = setupTest();

    const client = ctx.startClient(
      () =>
        new Response('<h1>Sign in to the network</h1>', {
          headers: { 'content-type': contentType },
        }),
    );

    await expect(client.readNote({ id: 'note_1' })).rejects.toThrowWithMessage(
      Error,
      /content type/u,
    );
  },
);
