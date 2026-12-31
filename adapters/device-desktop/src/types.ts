type SQLValue = Uint8Array | number | string | null;

// Runs one statement and answers at once. The start file opens it on a file in the save's folder.
export interface PlayEngine {
  readonly all: (
    sql: string,
    values: ReadonlyArray<SQLValue>,
  ) => ReadonlyArray<Readonly<Record<string, SQLValue>>>;
}
