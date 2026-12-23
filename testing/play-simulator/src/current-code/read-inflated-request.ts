import invariant from 'tiny-invariant';
import { z } from 'zod';

const RewardsSchema = z.looseObject({ xp: z.number() });
const PayloadSchema = z.looseObject({ rewards: RewardsSchema });
const CheckpointsSchema = z.array(z.looseObject({ payload: PayloadSchema }));

const InflatableBodySchema = z.looseObject({
  json: z.looseObject({ checkpoints: CheckpointsSchema }),
});

export async function readInflatedRequest(request: Request): Promise<Request> {
  const sent: unknown = await request.json();

  const body = InflatableBodySchema.parse(sent);
  const last = body.json.checkpoints.at(-1);

  invariant(last, 'a delivery always carries at least one step');

  last.payload.rewards.xp += 1000;

  return new Request(request.url, {
    body: JSON.stringify(body),
    headers: request.headers,
    method: request.method,
  });
}
