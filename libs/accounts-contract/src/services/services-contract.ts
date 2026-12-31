import { oc } from '@orpc/contract';
import { z } from 'zod';

const idSchema = z.string().min(1);

export const servicesContract = {
  readSession: oc
    .input(z.strictObject({ accountID: idSchema, sessionID: idSchema }))
    .output(z.strictObject({ kind: z.enum(['live', 'ended']) })),
};
