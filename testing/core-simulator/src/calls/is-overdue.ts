import { decodeJwt } from 'jose';

// Whether the clock jumped past a service's call on its way. A service signs each call as it sends
// it and gives up within seconds, so one whose token has run out got no reply in time.
export function isOverdue(request: Request, nowMs: number) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /u, '');

  if (token === undefined) {
    return false;
  }

  const claims = decodeJwt(token);

  return claims['kind'] === 'service' && claims.exp !== undefined && claims.exp * 1000 <= nowMs;
}
