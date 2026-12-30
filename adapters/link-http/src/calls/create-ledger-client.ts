import { NoReplyError } from '@vers/caller';
import {
  accountSchema,
  buildGearRowSchema,
  buildItemSchema,
  completionSchema,
  holdSchema,
  ledgerAnswerSchema,
} from '@vers/ledger-contract';
import { z } from 'zod';

type Send = (args: ReadonlyArray<unknown>) => Promise<unknown>;

export function createLedgerClient<Stat extends string>(send: Send, names: ReadonlyArray<Stat>) {
  const items = z.array(buildItemSchema(z.enum(names)));

  return (feature: string) => ({
    submit: (batch: unknown) => requestAnswer(send, [feature, 'submit', batch], ledgerAnswerSchema),
    readItems: (ids: ReadonlyArray<string>) =>
      requestRows(send, [feature, 'readItems', ids], items),
    listHolds: (after: string | null) =>
      requestRows(send, [feature, 'listHolds', after], z.array(holdSchema)),
    readHold: (key: string) => requestRows(send, [feature, 'readHold', key], holdSchema.nullable()),
  });
}

export function createAvatarClient<Stat extends string>(send: Send, names: ReadonlyArray<Stat>) {
  const gear = z.array(buildGearRowSchema(z.enum(names)));

  return (avatarID: string) => ({
    readAccount: () => requestRows(send, [avatarID, 'readAccount'], accountSchema),
    listGear: (after: string | null) => requestRows(send, [avatarID, 'listGear', after], gear),
  });
}

export function createCompletionReader(send: Send) {
  return (feature: string, avatarID: string, key: string) =>
    requestAnswer(send, [feature, avatarID, key], completionSchema);
}

async function requestAnswer<T>(send: Send, args: ReadonlyArray<unknown>, schema: z.ZodType<T>) {
  const body = await send(args);

  const parsed = schema.safeParse(body);

  return parsed.success ? parsed.data : { kind: 'unknown' as const };
}

async function requestRows<T>(send: Send, args: ReadonlyArray<unknown>, schema: z.ZodType<T>) {
  const body = await send(args);

  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    throw new NoReplyError('Ledger read unavailable');
  }

  return parsed.data;
}
