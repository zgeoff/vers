import * as jose from 'jose';

export interface MockContext extends Record<string, unknown> {
  readonly actingSessionID?: string | null;
  readonly actingUserID: string | null;
}

export function resolveSessionContext(request: Request): MockContext {
  const authorization = request.headers.get('authorization');

  if (authorization === null || !authorization.startsWith('Bearer ')) {
    return { actingUserID: null };
  }

  const token = authorization.slice('Bearer '.length);

  try {
    const claims = jose.decodeJwt(token);

    return {
      actingSessionID: typeof claims['sid'] === 'string' ? claims['sid'] : null,
      actingUserID: typeof claims.sub === 'string' ? claims.sub : null,
    };
  } catch {
    return { actingUserID: null };
  }
}
