// Another site can send a request to this computer, and can point its own name at it. A browser says
// where each request comes from, so only the page's own requests reach the drafts and the game.
export function isOwnRequest(request: Request, host: string): boolean {
  const url = new URL(request.url);

  if (request.headers.get('host') !== host) {
    return false;
  }

  return url.pathname.startsWith('/rpc')
    ? request.headers.get('sec-fetch-site') === 'same-origin'
    : request.method === 'GET';
}
