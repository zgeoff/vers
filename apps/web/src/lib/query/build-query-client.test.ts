import { expect, mock, test } from 'bun:test';
import { ORPCError } from '@orpc/client';
import { notFound, redirect } from '@tanstack/react-router';
import { NetworkFailureError } from '../offline/network-failure-error';
import { buildQueryClient } from './build-query-client';

test('it does not retry a 4xx service error', async () => {
  const queryClient = buildQueryClient(() => {});
  let attempts = 0;

  const result = queryClient.query({
    queryFn: () => {
      attempts += 1;
      throw new ORPCError('CONFLICT');
    },
    queryKey: ['conflict'],
    retryDelay: 0,
  });

  await expect(result).rejects.toMatchObject({ code: 'CONFLICT' });

  expect(attempts).toBe(1);
});

test('it retries a 5xx service error twice before failing', async () => {
  const queryClient = buildQueryClient(() => {});
  let attempts = 0;

  const result = queryClient.query({
    queryFn: () => {
      attempts += 1;
      throw new ORPCError('INTERNAL_SERVER_ERROR');
    },
    queryKey: ['server-fault'],
    retryDelay: 0,
  });

  await expect(result).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });

  expect(attempts).toBe(3);
});

test('it retries a network-style failure twice before failing', async () => {
  const queryClient = buildQueryClient(() => {});
  let attempts = 0;

  const result = queryClient.query({
    queryFn: () => {
      attempts += 1;
      throw new TypeError('fetch failed');
    },
    queryKey: ['network'],
    retryDelay: 0,
  });

  await expect(result).rejects.toThrowWithMessage(TypeError, 'fetch failed');

  expect(attempts).toBe(3);
});

test.each([
  ['a redirect', redirect({ href: '/login' })],
  ['a not-found', notFound()],
  ['a network failure', new NetworkFailureError({ cause: new TypeError('Failed to fetch') })],
])('it leaves %s out of the error reports', async (_label, thrown) => {
  const reportFault = mock<(cause: unknown) => void>();
  const queryClient = buildQueryClient(reportFault);

  await Promise.allSettled([
    queryClient.query({
      queryFn: () => {
        throw thrown;
      },
      queryKey: ['outcome'],
      retry: false,
    }),
  ]);

  // a later fault's report shows the earlier failure's report would have landed first
  await Promise.allSettled([
    queryClient.query({
      queryFn: () => Promise.reject(new Error('unexpected fault')),
      queryKey: ['fault'],
      retry: false,
    }),
  ]);

  expect(reportFault).toHaveBeenCalledExactlyOnceWith(new Error('unexpected fault'));
});
