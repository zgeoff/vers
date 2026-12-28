import { isDefinedError, safe } from '@orpc/client';
import { getRequest } from '@tanstack/react-start/server';
import { isSupersededAuthSession } from '../auth/is-superseded-auth-session';
import { markAuthSessionSuperseded } from '../auth/mark-auth-session-superseded';
import { readAuthSession } from '../auth/read-auth-session';
import { readSignedOutSessionID } from '../auth/read-signed-out-session-id';
import { removeAuthSession } from '../auth/remove-auth-session';
import { updateAuthSession } from '../auth/update-auth-session';
import { sessionExistenceClient } from './clients/session-existence-client';
import { sessionRefreshClient } from './clients/session-refresh-client';
import { verifyAccessToken } from './verify-access-token';

export type SessionActorOutcome =
  | { readonly kind: 'actor'; readonly sessionID: string; readonly userID: string }
  | { readonly kind: 'signed-out' }
  | { readonly kind: 'superseded' };

export async function loadSessionActor(): Promise<SessionActorOutcome> {
  const session = await readAuthSession();

  // a browser a takeover displaced keeps hearing it on every call until it signs in again, so the
  // worker learns of it even when one of the page's own calls reached the proxy first
  if (session.supersededSessionID !== undefined && isSupersededAuthSession(session)) {
    return resolveDeletedSession(session.supersededSessionID);
  }

  if (
    session.userID === undefined ||
    session.sessionID === undefined ||
    session.accessToken === undefined ||
    session.refreshToken === undefined
  ) {
    return { kind: 'signed-out' };
  }

  const verdict = await verifyAccessToken(session.accessToken);

  // a token no published key signed, or one signed for another user, is no session at all: the
  // cookie is cleared rather than refreshed, since a refresh would trust its claims
  if (verdict.kind === 'invalid' || verdict.userID !== session.userID) {
    await removeAuthSession();

    return { kind: 'signed-out' };
  }

  if (verdict.kind === 'valid') {
    const stillExists = await checkSessionStillExists(session.sessionID, session.userID);

    // the row is gone while the token this call carries is still valid: only a deletion does that,
    // never an expiry, which leaves the row in place for the refresh path below to judge
    if (!stillExists) {
      return resolveDeletedSession(session.sessionID);
    }

    return { kind: 'actor', sessionID: session.sessionID, userID: session.userID };
  }

  const refreshed = await resolveRefreshedTokens(session.sessionID, session.refreshToken);

  if (refreshed === 'expired') {
    await removeAuthSession();

    return { kind: 'signed-out' };
  }

  if (refreshed === 'superseded') {
    return resolveDeletedSession(session.sessionID);
  }

  await updateAuthSession({
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
  });

  return { kind: 'actor', sessionID: session.sessionID, userID: session.userID };
}

// a takeover and this browser's own sign-out both delete the session row; only the sign-out leaves
// its record in en_signed_out, which a late response from a call sent before it cannot overwrite
async function resolveDeletedSession(sessionID: string): Promise<SessionActorOutcome> {
  const signedOutSessionID = await readSignedOutSessionID();

  if (signedOutSessionID === sessionID) {
    await removeAuthSession();

    return { kind: 'signed-out' };
  }

  await markAuthSessionSuperseded(sessionID);

  return { kind: 'superseded' };
}

const sessionExistenceCache = new WeakMap<Request, Map<string, Promise<boolean>>>();

function checkSessionStillExists(sessionID: string, userID: string): Promise<boolean> {
  const request = getRequest();
  const perRequestCache = sessionExistenceCache.get(request) ?? new Map<string, Promise<boolean>>();

  sessionExistenceCache.set(request, perRequestCache);

  const cached = perRequestCache.get(sessionID);

  if (cached !== undefined) {
    return cached;
  }

  const check = readSessionStillExists(sessionID, userID);

  perRequestCache.set(sessionID, check);

  return check;
}

async function readSessionStillExists(sessionID: string, userID: string): Promise<boolean> {
  const row = await sessionExistenceClient.getSession(
    { id: sessionID },
    { context: { actingUserID: userID } },
  );

  return row !== null && row.userID === userID;
}

interface RefreshedTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
}

type RefreshFailure = 'expired' | 'superseded';

// concurrent calls for one session share a single refresh: racing the refresh call trips the
// service's refresh-token reuse detection, which revokes the session
const inFlightRefreshes = new Map<string, Promise<RefreshFailure | RefreshedTokens>>();

async function resolveRefreshedTokens(
  sessionID: string,
  refreshToken: string,
): Promise<RefreshFailure | RefreshedTokens> {
  const existing = inFlightRefreshes.get(sessionID);

  if (existing !== undefined) {
    return existing;
  }

  const refresh = runRefresh(sessionID, refreshToken);

  inFlightRefreshes.set(sessionID, refresh);

  try {
    return await refresh;
  } finally {
    inFlightRefreshes.delete(sessionID);
  }
}

async function runRefresh(
  sessionID: string,
  refreshToken: string,
): Promise<RefreshFailure | RefreshedTokens> {
  const [error, tokens] = await safe(
    sessionRefreshClient.refreshTokens({ id: sessionID, refreshToken }),
  );

  if (error === null) {
    return tokens;
  }

  if (isDefinedError(error)) {
    return error.code === 'SESSION_EXPIRED' ? 'expired' : 'superseded';
  }

  throw error;
}
