import { toSettledResult } from '@zgeoff/std';
import * as z from 'zod';
import { qaAccountsClient } from '../rpc/clients/qa-accounts-client';

const BodySchema = z.object({ json: z.object({ userID: z.string() }) });

export async function probeQAUser(request: Request): Promise<boolean> {
  const body = await toSettledResult(request.clone().json());

  if (body.status === 'rejected') {
    return false;
  }

  const parsed = BodySchema.safeParse(body.value);

  return parsed.success && qaAccountsClient.hasUser({ id: parsed.data.json.userID });
}
