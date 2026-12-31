import type { Compilable } from 'kysely';

export interface SQLiteFile {
  readonly processNumber: number;
  readonly read: <Row>(query: Compilable<Row>) => ReadonlyArray<Row>;
  readonly run: <Answer>(work: (tx: Tx) => NotAPromise<Answer>) => Answer;
  readonly close: () => void;
}

export interface Tx {
  readonly all: <Row>(query: Compilable<Row>) => ReadonlyArray<Row>;
}

export type SQLRow = Readonly<Record<string, SQLValue>>;

export type SQLValue = Uint8Array | number | string | null;

export type NotAPromise<Answer> = Answer extends PromiseLike<unknown> ? never : Answer;

export type OpenedFile =
  | { readonly kind: 'newer'; readonly version: number; readonly newest: number }
  | { readonly kind: 'opened'; readonly file: SQLiteFile }
  | { readonly kind: 'wrong-file' };

export interface Engine {
  readonly all: (sql: string, values: ReadonlyArray<SQLValue>) => ReadonlyArray<SQLRow>;
  readonly close: () => void;
}

export interface Migration {
  readonly number: number;
  readonly name: string;
  readonly up: (all: Engine['all']) => void;
}

export interface FileShape {
  readonly name: 'accounts.db' | 'features.db' | 'game.db' | 'play.db' | 'save.db';
  readonly applicationID: number;
  readonly migrations: ReadonlyArray<Migration>;
  readonly onRestore: ((all: Engine['all'], copiedAtMs: number, lostMs: number) => void) | null;
}

export interface SavedFile {
  readonly name: FileShape['name'];
  readonly bytes: Uint8Array;
}
