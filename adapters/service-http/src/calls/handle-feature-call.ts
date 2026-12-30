import { z } from 'zod';
import type { CallingPlayer } from '../routes/types';

const id = z.string().min(1);
const player = z.strictObject({ accountID: id, sessionID: id });
const featureCall = z.strictObject({ feature: id, name: id, avatarID: id, input: z.json() });

const featureReply = z.union([
  z.strictObject({ kind: z.literal('answered'), answer: z.json() }),
  z.strictObject({ kind: z.enum(['bad-input', 'no-such-avatar', 'no-such-call', 'unknown']) }),
]);

const featureHandler = z.function({
  input: [player, featureCall],
  output: z.promise(featureReply),
});

const featureCalls = z.object({ call: featureHandler });

export async function handleFeatureCall(calls: unknown, actor: CallingPlayer, request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  const sent = z.tuple([featureCall]).safeParse(body);

  if (!sent.success) {
    return new Response(null, { status: 400 });
  }

  const answer = await featureCalls.parse(calls).call(actor, sent.data[0]);

  return Response.json(answer);
}
