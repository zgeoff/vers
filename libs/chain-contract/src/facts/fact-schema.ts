import { z } from 'zod';
import { revealedNodeSchema } from './revealed-node-schema';
import { wearFactSchema } from './wear-fact-schema';

export const factSchema = z.discriminatedUnion('kind', [revealedNodeSchema, wearFactSchema]);
