import { CheckpointBatchEntrySchema, buildCheckpointHashFromEntry } from '@vers/contract-activity';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { buildForgedRequest } from './build-forged-request';

const ChangeableBodySchema = z.looseObject({
  json: z.looseObject({ checkpoints: z.array(CheckpointBatchEntrySchema) }),
});

// Moves the last step sent by a millisecond and signs it again, so the fight reads as whole and a
// replay of it does not agree.
export async function readChangedRequest(request: Request): Promise<Request> {
  const sent: unknown = await request.json();

  const body = ChangeableBodySchema.parse(sent);
  const last = body.json.checkpoints.at(-1);

  invariant(last, 'a delivery always carries at least one step');

  const changed = { ...last, payload: { ...last.payload, time: last.payload.time + 1 } };
  const signed = { ...changed, hash: buildCheckpointHashFromEntry(changed) };

  return buildForgedRequest(request, {
    ...body,
    json: { ...body.json, checkpoints: [...body.json.checkpoints.slice(0, -1), signed] },
  });
}
