import { readRevealableNode } from '@vers/node-grid';
import { buildNodeRoll } from '@vers/rolls/node';
import type { SQLiteFile, Tx } from '@vers/sqlite';
import { readAvatar } from '../create-avatar';
import { play } from '../storage/play';
import type { LootKeys, Player, PlayerCalls } from '../types';

type Nodes = Awaited<ReturnType<PlayerCalls['revealNodes']>>;

type Request = Parameters<PlayerCalls['revealNodes']>[1];

interface Parts extends Pick<LootKeys, 'readNodeKey'> {
  readonly read: SQLiteFile['run'];
  readonly run: (avatarID: string, work: (tx: Tx) => Nodes) => Promise<Nodes>;
}

export async function revealNodes(player: Player, input: Request, parts: Parts): Promise<Nodes> {
  const keys = await readNodeKeys(player, input, parts);

  return parts.run(input.avatarID, (tx) => {
    const avatar = readAvatar(tx, player, input.avatarID);
    const nodes = [];

    for (const id of new Set(input.nodeIDs)) {
      const node = readNode(tx, avatar, id, keys);

      if (node) {
        nodes.push(node);
      }
    }

    return nodes;
  });
}

async function readNodeKeys(
  player: Player,
  input: Request,
  parts: Pick<Parts, 'read' | 'readNodeKey'>,
) {
  const missing = parts.read((tx) => {
    const avatar = readAvatar(tx, player, input.avatarID);

    return [...new Set(input.nodeIDs)].filter(
      (id) => !findNode(tx, avatar.id, id) && readRevealPosition(tx, avatar.id, id) !== null,
    );
  });

  const keys = new Map<string, Uint8Array>();

  for (const id of missing) {
    const answer = await parts.readNodeKey(input.avatarID, id);

    if (answer.kind === 'key') {
      keys.set(id, answer.key);
    }
  }

  return keys;
}

export function readNode(
  tx: Tx,
  avatar: ReturnType<typeof readAvatar>,
  id: string,
  keys: ReadonlyMap<string, Uint8Array>,
) {
  const stored = findNode(tx, avatar.id, id);

  if (stored) {
    return stored;
  }

  const position = readRevealPosition(tx, avatar.id, id);

  if (!position) {
    return null;
  }

  const key = keys.get(id);

  if (!key) {
    return key;
  }

  const roll = buildNodeRoll(key, position.x, position.y, avatar.map_seed);

  tx.all(
    play.insertInto('play_revealed_nodes').values({
      avatar_id: avatar.id,
      node_id: id,
      seed: roll.seed,
      contents_roll: roll.contentsRoll,
    }),
  );

  return { kind: 'revealed-node' as const, id, ...roll };
}

function findNode(tx: Tx, avatarID: string, id: string) {
  const [row] = tx.all(
    play
      .selectFrom('play_revealed_nodes')
      .select(['seed', 'contents_roll as contentsRoll'])
      .where('avatar_id', '=', avatarID)
      .where('node_id', '=', id),
  );

  return row ? { kind: 'revealed-node' as const, id, ...row } : null;
}

function readRevealPosition(tx: Tx, avatarID: string, id: string) {
  return readRevealableNode(id, (nearby) => {
    const rows = tx.all(
      play
        .selectFrom('play_records')
        .select('value_json')
        .where('avatar_id', '=', avatarID)
        .where('kind', '=', 'node')
        .where('id', 'in', nearby),
    );

    for (const row of rows) {
      const value: unknown = JSON.parse(row.value_json);

      if (
        value !== null &&
        typeof value === 'object' &&
        'isCleared' in value &&
        value.isCleared === true
      ) {
        return true;
      }
    }

    return false;
  });
}
