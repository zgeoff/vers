import { expect, mock, spyOn, test } from 'bun:test';
import { act, waitFor } from '@testing-library/react';
import { renderHook } from '../../test-utils/render-hook';
import { useFormSend } from './use-form-send';

test('it hands the result of a sent call to the caller', async () => {
  const hook = renderHook(() => useFormSend());
  const onResult = mock(() => {});

  act(() => {
    hook.result.current.send(() => Promise.resolve('sent'), onResult);
  });

  await waitFor(() => {
    expect(hook.result.current.isPending).toBeFalse();
  });

  expect(onResult).toHaveBeenCalledExactlyOnceWith('sent');
  expect(hook.result.current.formError).toBeNull();
});

test('it reports the failure and no result when the call rejects', async () => {
  const hook = renderHook(() => useFormSend());
  const onResult = mock(() => {});

  act(() => {
    hook.result.current.send(() => Promise.reject(new Error('Service Unavailable')), onResult);
  });

  await waitFor(() => {
    expect(hook.result.current.isPending).toBeFalse();
  });

  expect(onResult).not.toHaveBeenCalled();

  expect(hook.result.current).toMatchObject({
    formError: 'Something went wrong. Please try again.',
    isPending: false,
  });
});

test('it tells the player to wait when the call rejects with a 429', async () => {
  const hook = renderHook(() => useFormSend());

  act(() => {
    hook.result.current.send(
      mock().mockRejectedValue(new Response('Too Many Requests', { status: 429 })),
      () => {},
    );
  });

  await waitFor(() => {
    expect(hook.result.current.formError).toBe(
      'Too many tries. Please wait a minute, then try again.',
    );
  });
});

test('it clears an earlier failure when the next call is sent', async () => {
  const hook = renderHook(() => useFormSend());

  act(() => {
    hook.result.current.send(
      () => Promise.reject(new Error('Service Unavailable')),
      () => {},
    );
  });

  await waitFor(() => {
    expect(hook.result.current.formError).not.toBeNull();
  });

  act(() => {
    hook.result.current.send(
      () => Promise.resolve('sent'),
      () => {},
    );
  });

  await waitFor(() => {
    expect(hook.result.current.isPending).toBeFalse();
  });

  expect(hook.result.current.formError).toBeNull();
});

test('it reports a fault in the result handler to the window', async () => {
  const hook = renderHook(() => useFormSend());

  const fault = new Error('the handler broke');

  const reported = spyOn(globalThis, 'reportError').mockImplementation(() => {});

  act(() => {
    hook.result.current.send(
      () => Promise.resolve('sent'),
      () => {
        throw fault;
      },
    );
  });

  await waitFor(() => {
    expect(reported).toHaveBeenCalledExactlyOnceWith(fault);
  });

  expect(hook.result.current.isPending).toBeFalse();
});
