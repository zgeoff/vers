import { nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';

export const gearRightSchema = z.strictObject({ itemID: nameSchema, rightID: nameSchema });
