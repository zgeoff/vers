interface Generated<T> {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
}

export interface SaveTables {
  save_identity: {
    singleton: Generated<number>;
    account_id: string;
    loot_root: Uint8Array;
  };
}
