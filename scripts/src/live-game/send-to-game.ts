// The address is on this machine, and a web proxy from the environment would see the token.
export function sendToGame(request: Request | string, timeoutMs: number): Promise<Response> {
  return fetch(request, { signal: AbortSignal.timeout(timeoutMs), proxy: false });
}
