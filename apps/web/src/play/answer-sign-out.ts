import { z } from 'zod';
import { readAuthSession } from '../lib/auth/read-auth-session';
import { removeAuthSession } from '../lib/auth/remove-auth-session';
import { removeCurrentSession } from '../lib/auth/remove-current-session';

const signOutSchema = z.strictObject({ accountID: z.string().min(1) });

// Ends the site's session after the game has left this device. It names the account that the player
// signed out of, so a late call never ends the session of whoever signed in since.
export async function answerSignOut(request: Request, address: string): Promise<Response> {
  // a browser adds the cookie to another site's request by itself, with that site's origin
  if (request.headers.get('origin') !== new URL(address).origin) {
    return buildAnswer(403);
  }

  const body = await readBody(request);

  const input = signOutSchema.safeParse(body);

  if (!input.success) {
    return buildAnswer(400);
  }

  const session = await readAuthSession();

  if (session.userID === input.data.accountID) {
    await removeCurrentSession(session);
    await removeAuthSession();
  }

  return buildAnswer(204);
}

function buildAnswer(status: number): Response {
  return new Response(null, { status, headers: { 'cache-control': 'no-store' } });
}

async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
