import type { ReadonlyDeep } from '@zgeoff/std';
import type { z } from 'zod';
import type { completionSchema } from './answers/completion-schema';
import type { ledgerAnswerSchema } from './answers/ledger-answer-schema';
import type { receiptSchema } from './answers/receipt-schema';
import type { refusalSchema } from './answers/refusal-schema';
import type { batchSchema } from './batch/batch-schema';
import type { consentSchema } from './batch/consent-schema';
import type { faucetSchema } from './batch/faucet-schema';
import type { buildItemSchema } from './goods/build-item-schema';
import type { countSchema } from './goods/count-schema';
import type { craftLineSchema } from './goods/craft-line-schema';
import type { goodsSchema } from './goods/goods-schema';
import type { partySchema } from './goods/party-schema';
import type { accountSchema } from './holdings/account-schema';
import type { buildGearRowSchema } from './holdings/build-gear-row-schema';
import type { holdSchema } from './holdings/hold-schema';

export type Name = string;

export type AccountID = string;

export type AvatarID = string;

export type ItemID = string;

export type ItemClass = Name;

export type Economy = string;

export interface Mark {
  readonly name: Name;
  readonly grantID: string;
}

export interface CountedContent {
  readonly name: Name;
  readonly title: string;
  readonly trades: boolean;
  readonly most: number;
}

export type Account = ReadonlyDeep<z.output<typeof accountSchema>>;

export type Ask = Omit<Batch, 'consents'>;

export type Batch = ReadonlyDeep<z.output<typeof batchSchema>>;

export type Burn = Extract<Move, { kind: 'burn' }>;

export type Completion = ReadonlyDeep<z.output<typeof completionSchema>>;

export type Consent = ReadonlyDeep<z.output<typeof consentSchema>>;

export type Count = ReadonlyDeep<z.output<typeof countSchema>>;

export type Craft = Extract<Move, { kind: 'craft' }>;

export type CraftLine = ReadonlyDeep<z.output<typeof craftLineSchema>>;

export type Faucet = ReadonlyDeep<z.output<typeof faucetSchema>>;

export type GearRowOf<Stat extends string> = ReadonlyDeep<
  z.output<ReturnType<typeof buildGearRowSchema<Stat>>>
>;

export type Give = Extract<Move, { kind: 'give' }>;

export type Goods = ReadonlyDeep<z.output<typeof goodsSchema>>;

export type HeldCount = Account['counts'][number];

export type Hold = ReadonlyDeep<z.output<typeof holdSchema>>;

export type HoldGoods = Extract<Move, { kind: 'hold' }>;

export type ItemOf<Stat extends string> = ReadonlyDeep<
  z.output<ReturnType<typeof buildItemSchema<Stat>>>
>;

export type LedgerAnswer = ReadonlyDeep<z.output<typeof ledgerAnswerSchema>>;

export type Move = Batch['moves'][number];

export type Moved = ReadonlyDeep<z.output<typeof receiptSchema>[number]>;

export type Party = ReadonlyDeep<z.output<typeof partySchema>>;

export type Refusal = z.output<typeof refusalSchema>;

export type Release = Extract<Move, { kind: 'release' }>;

export type Sell = Extract<Move, { kind: 'sell' }>;

export type Term = Hold['terms'][number];
