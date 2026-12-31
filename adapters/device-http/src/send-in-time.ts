import type { LinkOptions } from './types';

const REPLY_TIMEOUT_MS = 15_000;

type SendOptions = Pick<LinkOptions, 'clock' | 'send'>;

// Sends one request, and gives up on its answer after 15 seconds.
export async function sendInTime(
  options: SendOptions,
  address: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const request = new Request(address, { ...init, signal: controller.signal });

  const late = Promise.withResolvers<never>();

  const cancel = options.clock.schedule(() => {
    controller.abort();
    late.reject(new Error('No answer came in time'));
  }, REPLY_TIMEOUT_MS);

  try {
    // the race also covers the time that `send` takes to get a token, which no signal reaches
    return await Promise.race([options.send(request), late.promise]);
  } finally {
    cancel();
  }
}
