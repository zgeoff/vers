export const ENGINE_HASH = 'play-simulator-engine';
export const NEXT_ENGINE_HASH = 'play-simulator-next-engine';
export const OLD_CHECKER_URL = 'http://old-checker.test';
export const SCOPE_TYPE = 'world_map_node';

// each table that holds a player's play, in an order that a copy can be put back in
export const GAME_TABLES = [
  'activity_chains',
  'activities',
  'activity_checkpoints',
  'avatar_items',
  'avatar_grants',
] as const;
