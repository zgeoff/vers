import { expect, mock, test } from 'bun:test';
import { act } from '@testing-library/react';
import { renderHook } from '../../test-utils/render-hook';
import { useFormSend } from './use-form-send';

test('it hands the result of a sent call to the caller', async () => {
  const hook = renderHook(() => useFormSend());
  const onResult = mock(() => {});

  await act(() => hook.result.current.send(() => Promise.resolve('sent'), onResult));

  expect(onResult).toHaveBeenCalledExactlyOnceWith('sent');
  expect(hook.result.current.formError).toBeNull();
});

test('it reports the failure and no result when the call rejects', async () => {
  const hook = renderHook(() => useFormSend());
  const onResult = mock(() => {});

  await act(() =>
    hook.result.current.send(() => Promise.reject(new Error('Service Unavailable')), onResult),
  );

  expect(onResult).not.toHaveBeenCalled();

  expect(hook.result.current).toMatchObject({
    formError: 'Something went wrong. Please try again.',
    isPending: false,
  });
});

test('it tells the player to wait when the call rejects with a 429', async () => {
  const hook = renderHook(() => useFormSend());

  await act(() =>
    hook.result.current.send(
      mock().mockRejectedValue(new Response('Too Many Requests', { status: 429 })),
      () => {},
    ),
  );

  expect(hook.result.current.formError).toBe(
    'Too many tries. Please wait a minute, then try again.',
  );
});

test('it clears an earlier failure when the next call is sent', async () => {
  const hook = renderHook(() => useFormSend());

  await act(() =>
    hook.result.current.send(
      () => Promise.reject(new Error('Service Unavailable')),
      () => {},
    ),
  );

  await act(() =>
    hook.result.current.send(
      () => Promise.resolve('sent'),
      () => {},
    ),
  );

  expect(hook.result.current.formError).toBeNull();
});
