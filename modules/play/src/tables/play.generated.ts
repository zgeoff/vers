interface Generated<T> {
  readonly __select__: T;
  readonly __insert__: T | undefined;
  readonly __update__: T;
}

export interface PlayTables {
  play_avatars: {
    id: string;
    account_id: string;
    name: string;
    way: string;
    request_id: string;
    map_seed: number;
    created_at_ms: number;
    deleted_at_ms: number | null;
    xp: number;
    level: number;
    history_id: string | null;
    tip_id: string | null;
    tip_entry_id: string | null;
    open_entry_id: string | null;
    link_count: number;
    settled_entry_id: string | null;
    settled_core_json: string | null;
    plan_json: string | null;
    last_link_at_ms: number | null;
    held_at_ms: number | null;
    hold_ended_at_ms: number | null;
    hold_json: string | null;
    hold_started_at_ms: number | null;
    settled_open_entry_id: string | null;
  };
  play_contents: {
    version: string;
    document: string;
  };
  play_entries: {
    id: string;
    avatar_id: string;
    history_id: string;
    position: number;
    session_id: string | null;
    entry_json: string | null;
    stated_json: string | null;
    paid_xp: number | null;
    bytes: Generated<number>;
    landed_at_ms: number;
    void_at_ms: number | null;
    role: string;
    version: number;
    settled_at_ms: number | null;
  };
  play_histories: {
    id: string;
    avatar_id: string;
    started_at_ms: number;
    end_reason: string | null;
    ended_at_ms: number | null;
    after_id: string | null;
  };
  play_records: {
    avatar_id: string;
    kind: string;
    id: string;
    value_json: string;
  };
  play_released_content: {
    id: Generated<number>;
    document: string;
  };
  play_revealed_nodes: {
    avatar_id: string;
    node_id: string;
    seed: string;
    contents_roll: number;
  };
  play_reward_generation: {
    singleton: Generated<number>;
    generation: string;
  };
  play_rights: {
    avatar_id: string;
    right_id: string;
    history_id: string;
    item_id: string;
    hash: string | null;
    fact_json: string | null;
    returned_at_ms: number | null;
  };
  play_rules_files: {
    hash: string;
    source: string;
  };
  play_rules_versions: {
    number: Generated<number>;
    file_hash: string;
    content_version: string;
    lowest_app_number: number;
    play_format: number;
    created_at_ms: number;
    replaced_at_ms: number | null;
  };
  play_steps: {
    history_id: string;
    id: string;
    open_entry_id: string;
    position: number;
    bytes: Generated<number>;
    at_ms: number;
    result: string;
  };
  play_writers: {
    account_id: string;
    device_id: string | null;
    sign_in_number: number;
    issued_number: number;
    time_left_ms: number | null;
    time_left_at_ms: number;
    time_rate: number;
    restored_to_ms: number | null;
    unpaid_bytes: number;
    restore_answered: Generated<number>;
  };
}
