import invariant from 'tiny-invariant';
import { buildForgedRequest } from './build-forged-request';
import { StartBodySchema } from './start-body-schema';

const EXTRA_XP = 1000;

export async function readOverstatedStart(request: Request): Promise<Request> {
  const sent: unknown = await request.json();

  const body = StartBodySchema.parse(sent);
  const start = body.json.activityStart;

  invariant(start, 'only a request that starts a fight is overstated');

  start.buildSnapshot.xp += EXTRA_XP;

  return buildForgedRequest(request, body);
}
