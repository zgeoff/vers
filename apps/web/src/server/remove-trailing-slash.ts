export function removeTrailingSlash(
  request: Request,
  next: () => Promise<Response>,
): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.slice(0, -1);

    // Fly's proxy ends TLS and sets this header, so the request's own URL always reads http
    if (request.headers.has('x-forwarded-proto')) {
      url.protocol = 'https:';
    }

    return Promise.resolve(Response.redirect(url.toString(), 302));
  }

  return next();
}
