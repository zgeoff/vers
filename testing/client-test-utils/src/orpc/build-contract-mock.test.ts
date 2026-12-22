import { expect, expectTypeOf, test } from 'bun:test';
import assert from 'node:assert/strict';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { RouterContractClient } from '@orpc/contract';
import { oc } from '@orpc/contract';
import { openapi } from '@orpc/openapi';
import { implement } from '@orpc/server';
import type { HttpHandler } from 'msw';
import * as z from 'zod';
import { buildContractMock } from './build-contract-mock';
import { buildMockService } from './build-mock-service';
import { network } from './mocks/network';

type SecretContext = Record<string, unknown> & { actingUserID: string | null };

function setupTest() {
  const contract = {
    getOther: oc
      .meta(openapi({ method: 'GET', path: '/other' }))
      .input(z.object({}))
      .output(z.object({ value: z.string() })),

    getSecret: oc
      .errors({ UNAUTHORIZED: { data: z.object({ reason: z.string() }) } })
      .meta(openapi({ method: 'GET', path: '/secret' }))
      .input(z.object({}))
      .output(z.object({ value: z.string() })),
  };

  const implementer = implement(contract).$context<SecretContext>();

  network.use(
    ...buildMockService({
      baseUrl: 'http://secret.test',
      contract,
      resolveContext: (request: Request): SecretContext => {
        const header = request.headers.get('authorization') ?? '';
        const actingUserID = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;

        return { actingUserID };
      },
      router: {
        getOther: implementer.getOther.handler(() => ({ value: 'base-other' })),
        getSecret: implementer.getSecret.handler((opts) => ({
          value: `base-secret-for-${opts.context.actingUserID ?? 'anonymous'}`,
        })),
      },
    }),
  );

  return { contract };
}

test('it resolves the actingUserID a client forwards via the Authorization header', async () => {
  const ctx = setupTest();

  const client: RouterContractClient<typeof ctx.contract> = createORPCClient(
    new RPCLink({
      headers: { authorization: 'Bearer user_1' },
      origin: 'http://secret.test',
      url: '/rpc',
    }),
  );

  const result = await client.getSecret({});

  expect(result).toStrictEqual({ value: 'base-secret-for-user_1' });
});

test('it overrides only the mocked procedure, leaving the rest on the base backend', async () => {
  const ctx = setupTest();

  const mock = buildContractMock({
    baseUrl: 'http://secret.test',
    contract: ctx.contract,
    resolveContext: (request: Request): SecretContext => {
      const header = request.headers.get('authorization') ?? '';
      const actingUserID = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;

      return { actingUserID };
    },
  });

  network.use(
    mock.getSecret.handler((opts) => ({
      value: `overridden-for-${opts.context.actingUserID}`,
    })),
  );

  const client: RouterContractClient<typeof ctx.contract> = createORPCClient(
    new RPCLink({
      headers: { authorization: 'Bearer user_2' },
      origin: 'http://secret.test',
      url: '/rpc',
    }),
  );

  const secret = await client.getSecret({});
  const other = await client.getOther({});

  expect(secret).toStrictEqual({ value: 'overridden-for-user_2' });
  expect(other).toStrictEqual({ value: 'base-other' });
});

test('it surfaces a mock-thrown typed error as a defined ORPCError client-side', async () => {
  const ctx = setupTest();

  const mock = buildContractMock({
    baseUrl: 'http://secret.test',
    contract: ctx.contract,
    resolveContext: (request: Request): SecretContext => {
      const header = request.headers.get('authorization') ?? '';
      const actingUserID = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;

      return { actingUserID };
    },
  });

  network.use(
    mock.getSecret.handler((opts) => {
      throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
    }),
  );

  const client: RouterContractClient<typeof ctx.contract> = createORPCClient(
    new RPCLink({
      headers: { authorization: 'Bearer user_3' },
      origin: 'http://secret.test',
      url: '/rpc',
    }),
  );

  await expect(client.getSecret({})).rejects.toMatchObject({ data: { reason: 'missing-session' } });
});

test('it overrides a nested-namespace procedure while a sibling top-level call stays on the base backend', async () => {
  const authContract = {
    getStatus: oc
      .meta(openapi({ method: 'GET', path: '/status' }))
      .input(z.object({}))
      .output(z.object({ status: z.string() })),

    stepUp: {
      getPendingTransaction: oc
        .meta(openapi({ method: 'GET', path: '/step-up/pending' }))
        .input(z.object({}))
        .output(z.object({ transactionID: z.string() })),
    },
  };

  const implementer = implement(authContract);

  network.use(
    ...buildMockService({
      baseUrl: 'http://auth.test',
      contract: authContract,
      resolveContext: () => ({}),
      router: {
        getStatus: implementer.getStatus.handler(() => ({ status: 'base-status' })),
        stepUp: {
          getPendingTransaction: implementer.stepUp.getPendingTransaction.handler(() => ({
            transactionID: 'base-txn',
          })),
        },
      },
    }),
  );

  const mock = buildContractMock({
    baseUrl: 'http://auth.test',
    contract: authContract,
    resolveContext: () => ({}),
  });

  network.use(
    mock.stepUp.getPendingTransaction.handler(() => ({ transactionID: 'overridden-txn' })),
  );

  const link = new RPCLink({ origin: 'http://auth.test', url: '/rpc' });

  const client: RouterContractClient<typeof authContract> = createORPCClient(link);

  const pending = await client.stepUp.getPendingTransaction({});
  const status = await client.getStatus({});

  expect(pending).toStrictEqual({ transactionID: 'overridden-txn' });
  expect(status).toStrictEqual({ status: 'base-status' });
});

test('it surfaces a raw Response returned by a mock handler verbatim to the client transport', async () => {
  const rawContract = {
    getSecret: oc
      .meta(openapi({ method: 'GET', path: '/secret' }))
      .input(z.object({}))
      .output(z.object({ value: z.string() })),
  };

  const mock = buildContractMock({
    baseUrl: 'http://raw.test',
    contract: rawContract,
    resolveContext: () => ({}),
  });

  network.use(
    mock.getSecret.handler(
      () =>
        new Response('teapot', {
          headers: { 'x-raw': 'yes' },
          status: 418,
        }),
    ),
  );

  let transportResponse: Response | undefined;

  const sendRequest = async (url: string, init: RequestInit): Promise<Response> => {
    const response = await fetch(url, init);

    transportResponse = response.clone();

    return response;
  };

  const link = new RPCLink({
    fetch: sendRequest,
    origin: 'http://raw.test',
    url: '/rpc',
  });

  const client: RouterContractClient<typeof rawContract> = createORPCClient(link);

  await expect(client.getSecret({})).toReject();

  assert.ok(transportResponse, 'expected the transport to receive a response');

  const body = await transportResponse.text();

  expect(transportResponse.status).toBe(418);
  expect(transportResponse.headers.get('x-raw')).toBe('yes');
  expect(body).toBe('teapot');
});

test("it types a nested procedure's handler from a concrete contract", () => {
  const read = oc.input(z.object({ id: z.string() })).output(z.object({ name: z.string() }));

  const mock = buildContractMock({
    baseUrl: 'http://typed.test',
    contract: { user: { read } },
    resolveContext: () => ({}),
  });

  expectTypeOf(mock).not.toBeNever();
  expectTypeOf(mock.user.read.handler).returns.toEqualTypeOf<HttpHandler>();
  expectTypeOf(mock.user.read.handler).toBeCallableWith((args) => ({ name: args.input.id }));
});

test('it builds a handler for a procedure named like an inherited Object method', () => {
  const contract = {
    nested: {
      toString: oc
        .meta(openapi({ method: 'GET', path: '/nested/to-string' }))
        .input(z.object({}))
        .output(z.object({ value: z.string() })),
    },
  };

  const mock = buildContractMock({
    baseUrl: 'http://inherited.test',
    contract,
    resolveContext: () => ({}),
  });

  const handler = mock.nested.toString.handler(() => ({ value: 'mocked' }));

  expect(handler.info.path).toBe('http://inherited.test/rpc/nested/toString');
});
