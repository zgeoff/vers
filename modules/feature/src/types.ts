import type { Clock, Link, Unknown } from '@vers/caller';
import type { Json } from '@vers/canonical-json';
import type { Ask, AvatarID, Completion, Count, LedgerAnswer } from '@vers/ledger-contract';
import type { AvatarLedger, CallsToGame, FeatureLedger, Player } from '@vers/play/contract';
import type { OwnFigure, Report } from '@vers/report';
import type { SQLiteFile } from '@vers/sqlite';
import type { z } from 'zod';

export type { FeatureLedger, GearRow } from '@vers/play/contract';

export interface FeatureDeps {
  readonly ledger: FeatureLedger;
  readonly clock: Clock;
}

export interface Feature<ID extends string, Row, Contract extends FeatureContract> {
  readonly id: ID;
  readonly contract: Contract;
  readonly rowSchema: RowSchema<Row>;
  readonly faucetPerDay: ReadonlyArray<Count>;
  readonly figures: ReadonlyArray<`${ID}/${string}`>;
  readonly onReport?: (report: Report, avatar: ReportedAvatar<Row, ID>) => undefined;
  readonly calls: {
    readonly [Name in keyof Contract]: (
      player: CallingAvatar<Row>,
      input: InputOf<Contract[Name]>,
    ) => Promise<OutputOf<Contract[Name]>>;
  };
}

export interface CallingAvatar<Row> {
  readonly readCompletion: (key: string) => Promise<Completion>;
  readonly avatarID: AvatarID;
  readonly rows: AvatarRows<Row>;
  readonly goods: AvatarLedger;
}

export interface ReportedAvatar<Row, ID extends string> {
  readonly rows: AvatarRows<Row>;
  readonly sendReport: (figures: ReadonlyArray<OwnFigure<ID>>) => void;
}

export interface FeatureCalls {
  readonly call: (player: Player, sent: FeatureCall) => Promise<FeatureCallAnswer>;
}

export interface FeatureCall {
  readonly feature: string;
  readonly name: string;
  readonly avatarID: AvatarID;
  readonly input: Json;
}

export type FeatureCallAnswer =
  | Unknown
  | { readonly kind: 'answered'; readonly answer: Json }
  | { readonly kind: 'bad-input' | 'no-such-avatar' | 'no-such-call' };

export interface AvatarRows<Row> {
  readonly read: (id: string) => Row | null;
  readonly list: (afterID: string | null) => ReadonlyArray<{ id: string; row: Row }>;
  readonly update: (id: string, change: (row: Row | null) => Row | null) => void;
  readonly updateAll: (change: (row: Row, id: string) => Row | null) => undefined;
}

export type PayAnswer = LedgerAnswer | { readonly kind: 'needs-yes'; readonly ask: Ask };

export interface FeaturesParts {
  readonly link: Link<FeatureCalls>;
  readonly file: SQLiteFile;
  readonly game: CallsToGame;
  readonly features: ReadonlyArray<ListedFeature>;
  readonly clock: Clock;

  // tells an agent of a fault that no caller sees
  readonly reportError: (error: unknown) => void;
}

export interface SoloExample {
  readonly name: string;
  readonly steps: ReadonlyArray<
    | { kind: 'call'; feature: string; name: string; sent: Json }
    | { kind: 'fight'; activityID: string; nodeID: string }
    | { kind: 'pass-time'; ms: number }
  >;
}

export type RowSchema<Row> = z.ZodType<Row>;

export type FeatureContract = Readonly<
  Record<
    string,
    {
      readonly '~orpc': {
        readonly __TInputSchema?: { type: z.ZodType };
        readonly __TOutputSchema?: { type: z.ZodType };
        readonly inputSchemas?: ReadonlyArray<unknown> | undefined;
        readonly outputSchemas?: ReadonlyArray<unknown> | undefined;
      };
    }
  >
>;

export type InputOf<Procedure extends FeatureContract[string]> = z.output<
  NonNullable<Procedure['~orpc']['__TInputSchema']>['type']
>;

export type OutputOf<Procedure extends FeatureContract[string]> = z.input<
  NonNullable<Procedure['~orpc']['__TOutputSchema']>['type']
>;

export interface ListedFeature {
  readonly id: string;
  readonly create: (
    deps: FeatureDeps,
    file: SQLiteFile,
  ) => {
    readonly names: ReadonlyArray<string>;
    readonly serve: (
      player: Player,
      sent: FeatureCall,
      goods: AvatarLedger,
      readCompletion: CallingAvatar<unknown>['readCompletion'],
    ) => Promise<FeatureCallAnswer>;
  };
}
