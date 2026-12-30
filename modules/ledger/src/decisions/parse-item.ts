import { buildItemSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import type { Context } from './types';

export function parseItem(statNames: Context['statNames'], text: string) {
  const schema = buildItemSchema(z.enum(statNames));

  return schema.parse(JSON.parse(text));
}
