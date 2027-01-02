import { pickPlayPath } from '../lib/pick-play-path';

export function redirectToPlay(request: Request, next: () => Promise<Response>): Promise<Response> {
  const url = new URL(request.url);

  const path = pickPlayPath(`${url.pathname}${url.search}`);

  return path === null
    ? next()
    : Promise.resolve(new Response(null, { headers: { location: path }, status: 302 }));
}
