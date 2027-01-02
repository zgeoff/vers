import { swapAppCodeOutputSchema } from '@vers/accounts-contract';
import type { AppSession } from '@vers/accounts-contract';
import type { Clock } from '@zgeoff/std';
import { toSettledResult } from '@zgeoff/std';

interface SwapParts {
  readonly site: string;
  readonly clock: Pick<Clock, 'now' | 'sleep'>;
  readonly send: (request: Request) => Promise<Response>;
}

interface SentCode {
  readonly code: string;
  readonly redirectAddress: string;
  readonly verifier: string;
}

// a code lasts a minute, and a swap of it can be repeated until then
const CODE_LIFE_MS = 60_000;
const RETRY_MS = 1000;

// Swaps the code for the app's session, and asks again when the answer was lost. Null when the site
// refuses, or when the code has run out.
export async function swapCode(parts: SwapParts, sent: SentCode): Promise<AppSession | null> {
  const endsAtMs = parts.clock.now() + CODE_LIFE_MS;

  while (parts.clock.now() < endsAtMs) {
    const asked = await toSettledResult(askOnce(parts, sent));

    if (asked.status === 'fulfilled') {
      return asked.value;
    }

    await parts.clock.sleep(RETRY_MS);
  }

  return null;
}

const CALL_LIMIT_MS = 10_000;

async function askOnce(parts: SwapParts, sent: SentCode) {
  const reply = await parts.send(
    new Request(`${parts.site}/api/accounts/swapAppCode`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sent),
      redirect: 'error',
      signal: AbortSignal.timeout(CALL_LIMIT_MS),
    }),
  );

  // the site never takes a code that it can't read, so asking again is no use
  if (reply.status === 400) {
    return null;
  }

  const body: unknown = await reply.json();

  const answer = swapAppCodeOutputSchema.parse(body);

  return answer.kind === 'session' ? answer.session : null;
}
