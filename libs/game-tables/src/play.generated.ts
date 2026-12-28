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
  };
}
