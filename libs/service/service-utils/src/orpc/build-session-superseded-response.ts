import { RPCSerializer } from '@orpc/client';
import { createORPCErrorConstructorMap } from '@orpc/contract';
import { ERROR_STATUS_MAP } from '@vers/contract-base';
import * as z from 'zod';
import { SESSION_SUPERSEDED_HEADER } from './session-superseded-header';

const errors = createORPCErrorConstructorMap({
  UNAUTHORIZED: { data: z.object({ reason: z.literal('missing-session') }) },
});

const rpcSerializer = new RPCSerializer();

export function buildSessionSupersededResponse(): Response {
  // a defined error in the RPC wire format: an empty body decodes as an undefined error, which a
  // client reads as a lost connection rather than the server's refusal
  const error = errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });

  return Response.json(rpcSerializer.serialize(error.toJSON()), {
    headers: { [SESSION_SUPERSEDED_HEADER]: '1' },
    status: ERROR_STATUS_MAP.UNAUTHORIZED,
  });
}
