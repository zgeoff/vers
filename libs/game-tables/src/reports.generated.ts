interface Generated<T> {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
}

export interface ReportsTables {
  reports_heads: {
    avatar_id: string;
    number: number;
    played_at_ms: number;
  };
  reports_play: {
    position: Generated<number>;
    avatar_id: string;
    number: number;
    report: string;
    saved_at_ms: number;
  };
}
