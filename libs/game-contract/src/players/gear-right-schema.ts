import { nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';

// the game stores both for each right that a player returns, whether or not it ever prepared one
export const gearRightSchema = z.strictObject({
  itemID: nameSchema.max(512),
  rightID: nameSchema.max(64),
});
