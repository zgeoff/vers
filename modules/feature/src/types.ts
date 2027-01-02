import type { Clock, Link } from '@vers/caller';
import type { Json } from '@vers/canonical-json';
import type { FeatureAnswer, FeatureCall } from '@vers/feature-contract';
import type { Ask, AvatarID, Completion, Count, LedgerAnswer } from '@vers/ledger-contract';
import type { AvatarLedger, CallsToGame, FeatureLedger, Player } from '@vers/play/contract';
import type { OwnFigure, Report } from '@vers/report';
import type { SQLiteFile } from '@vers/sqlite';
import type { z } from 'zod';

export type { FeatureLedger, GearRow } from '@vers/play/contract';

export interface FeatureDeps {
  readonly ledger: FeatureLedger;
  readonly clock: Clock;
  readonly readItemContent: CallsToGame['readItemContent'];
}

// what a feature with the tag `online` is made with, which can look for another player's avatar
export interface OnlineDeps extends FeatureDeps {
  readonly readAvatarID: CallsToGame['readAvatarID'];
}

export interface Feature<
  ID extends string,
  Row,
  Contract extends FeatureContract,
  Caller = CallingAvatar<Row>,
> {
  readonly id: ID;
  readonly contract: Contract;
  readonly rowSchema: RowSchema<Row>;
  readonly faucetPerDay: ReadonlyArray<Count>;
  readonly figures: ReadonlyArray<`${ID}/${string}`>;
  readonly onReport?: (report: Report, avatar: ReportedAvatar<Row, ID>) => undefined;

  // the kit hands over each row whose time has come, and again a minute later until its time is
  // cleared or changed
  readonly onDue?: (id: string, row: Row, owner: DueAvatar<Row>) => Promise<void>;
  readonly calls: {
    readonly [Name in keyof Contract]: (
      player: Caller,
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

// what a feature with the tag `online` gets, whose players share rows
export interface OnlineAvatar<Row> extends CallingAvatar<Row> {
  readonly shared: AvatarRows<Row>;
}

export type OnlineFeature<ID extends string, Row, Contract extends FeatureContract> = Feature<
  ID,
  Row,
  Contract,
  OnlineAvatar<Row>
>;

export interface DueAvatar<Row> {
  // null for a row that the players share
  readonly avatarID: AvatarID | null;

  // the rows that the due one is among
  readonly rows: AvatarRows<Row>;
}

export interface ReportedAvatar<Row, ID extends string> {
  readonly rows: AvatarRows<Row>;
  readonly sendReport: (figures: ReadonlyArray<OwnFigure<ID>>) => void;
}

export interface FeatureCalls {
  readonly call: (player: Player, sent: FeatureCall) => Promise<FeatureAnswer>;
}

export interface AvatarRows<Row> {
  readonly read: (id: string) => Row | null;
  readonly list: (afterID: string | null) => ReadonlyArray<{ id: string; row: Row }>;
  readonly update: (id: string, change: (row: Row | null) => Row | null, at?: SetTime) => void;
  readonly updateAll: (change: (row: Row, id: string) => Row | null) => undefined;
}

// when the feature must act on a row. A row that is updated without one has no time
export interface SetTime {
  readonly dueAtMs: number;
}

export type PayAnswer = LedgerAnswer | { readonly kind: 'needs-yes'; readonly ask: Ask };

export interface FeaturesParts {
  readonly link: Link<FeatureCalls>;
  readonly file: SQLiteFile;
  readonly game: CallsToGame;
  readonly features: ReadonlyArray<ListedFeature>;
  readonly clock: Clock;

  // how long to wait before asking the game for reports again. A test waits for them in real time
  readonly askEveryMs?: number | undefined;

  // how many times each name has lost its feature, when a test removes one of its own
  readonly removals?: Readonly<Record<string, number>> | undefined;

  // tells an agent of a fault that no caller sees
  readonly reportError: (error: unknown) => void;
}

export interface FeatureExample {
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
    deps: OnlineDeps,
    file: SQLiteFile,
  ) => {
    readonly names: ReadonlyArray<string>;
    readonly serve: (
      player: Player,
      sent: FeatureCall,
      goods: AvatarLedger,
      readCompletion: CallingAvatar<unknown>['readCompletion'],
    ) => Promise<FeatureAnswer>;
  };
}
