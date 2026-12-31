type Send = (request: Request) => Promise<Response>;

type Schedule = (fire: () => void, delayMs: number) => () => void;

// Ends a call on the simulated clock, as an aborted fetch does. A later reply goes nowhere.
export function limitCall(send: Send, schedule: Schedule, timeoutMs: number): Send {
  return async (request) => {
    const late = Promise.withResolvers<never>();

    const cancel = schedule(() => {
      late.reject(new DOMException('The call timed out', 'TimeoutError'));
    }, timeoutMs);

    try {
      return await Promise.race([send(request), late.promise]);
    } finally {
      cancel();
    }
  };
}
