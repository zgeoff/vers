interface Generated<T> {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
}

export interface FeatureTables {
  feature_cursors: {
    reader: string;
    position: number;
  };
  feature_numbers: {
    stream: string;
    avatar_id: string;
    number: number;
  };
  feature_removals: {
    feature: string;
    removals: number;
    released: Generated<number>;
  };
  feature_reports: {
    position: Generated<number>;
    stream: string;
    avatar_id: string;
    number: number;
    report: string;
    saved_at_ms: number;
  };
  feature_rows: {
    feature: string;
    avatar_id: string;
    id: string;
    row: string;
    due_at_ms: number | null;
  };
}
