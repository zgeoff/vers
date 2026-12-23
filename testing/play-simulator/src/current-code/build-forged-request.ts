export function buildForgedRequest(request: Request, body: unknown): Request {
  return new Request(request.url, {
    body: JSON.stringify(body),
    headers: request.headers,
    method: request.method,
  });
}
