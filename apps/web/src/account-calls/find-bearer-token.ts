// The session of the desktop app, which sends it in a header. Undefined for a request without one.
export function findBearerToken(request: Request): string | undefined {
  const header = request.headers.get('authorization') ?? '';

  return /^Bearer (?<token>\S+)$/u.exec(header)?.groups?.['token'];
}
