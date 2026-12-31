import { z } from 'zod';

const signedInSchema = z.object({ kind: z.literal('token'), accountID: z.string().min(1) });

// The account of the site's session, or null when nobody is signed in or no answer came in time.
export async function readSignedInAccount(
  send: (path: string, init: RequestInit) => Promise<Response>,
  limitMs: number,
): Promise<string | null> {
  try {
    const response = await send('/api/accounts/readToken?use=play', {
      method: 'POST',
      signal: AbortSignal.timeout(limitMs),
    });

    const body: unknown = await response.json();

    const answer = signedInSchema.safeParse(body);

    return answer.success ? answer.data.accountID : null;
  } catch {
    return null;
  }
}
