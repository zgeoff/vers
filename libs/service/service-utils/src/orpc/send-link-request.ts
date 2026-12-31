export function sendLinkRequest(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, init);
}
