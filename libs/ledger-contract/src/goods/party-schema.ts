import { z } from 'zod';
import { nameSchema } from './name-schema';

export const partySchema = z.strictObject({ kind: z.literal('avatar'), avatarID: nameSchema });
