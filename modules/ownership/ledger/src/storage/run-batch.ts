import type { Tx } from '@vers/sqlite';
import { decideBatch } from '../decisions/decide-batch';
import { parseBatch } from '../decisions/parse-batch';
import type { Context, State } from '../decisions/types';
import type { LedgerPorts } from '../types';
import { readRows } from './read-rows';
import { writeChanges } from './write-changes';

interface Request {
  input: unknown;
  keys: ReadonlyMap<number, Uint8Array>;
}

export function runBatch(tx: Tx, ports: LedgerPorts, context: Context, request: Request) {
  const input = request.input;
  const batch = parseBatch(context, input);
  const feature = context.caller.kind === 'play' ? '' : context.caller.name;
  const rows = readRows(tx, context.statNames);

  const empty: State = {
    avatars: [],
    items: [],
    holds: [],
    balances: [],
    batches: [],
    faucets: [],
  };

  const batches = batch ? rows.batches(feature, batch.key) : [];

  if (!batch || batches.length > 0) {
    const answer = decideBatch({ ...empty, batches }, context, input).answer;

    return { answer, before: empty.faucets, after: empty.faucets };
  }

  const avatars = new Set<string>();
  const items = new Set<string>();
  const names = new Set<string>();
  const listings = new Set<string>();

  const crafts: Array<Context['crafts'][number]> = [];
  let grants = 0;

  for (const [index, move] of batch.decisions.entries()) {
    if ('holdID' in move) {
      listings.add(move.holdID);
    }

    if ('itemID' in move) {
      items.add(move.itemID);
    }

    if ('goods' in move) {
      if (move.from.kind === 'avatar') {
        avatars.add(move.from.avatarID);
      }

      for (const id of move.goods.items) {
        items.add(id);
      }

      for (const count of move.goods.counts) {
        names.add(count.name);
      }

      if (move.kind === 'give') {
        avatars.add(move.to.avatarID);

        grants += move.goods.counts.length;
      }
    }

    if (move.kind === 'hold') {
      avatars.add(move.owner.avatarID);

      for (const term of move.terms) {
        names.add(term.for.name);

        if (term.to !== 'anyone') {
          term.to.forEach((id) => {
            avatars.add(id);
          });
        }
      }
    }

    if (move.kind === 'mint') {
      avatars.add(move.to);

      for (const item of move.items) {
        items.add(item.id);
      }

      for (const count of move.counts) {
        names.add(count.name);
      }

      grants += move.counts.length;
    }

    if (move.kind === 'sell') {
      avatars.add(move.to);
      names.add(move.price.name);

      grants++;
    }

    if (move.kind === 'craft') {
      avatars.add(move.by);

      const key = request.keys.get(index);
      const [owned] = rows.items([move.itemID]);

      if (key && owned?.owner === move.by) {
        const result = ports.makeCrafted({
          item: owned.item,
          craft: move.craft,
          revision: move.revision,
          craftKey: key,
        });

        if (result.kind === 'made') {
          items.add(result.item.id);
        }

        crafts.push({ index, result });
      }
    }
  }

  const holds = rows.holds(feature, [...listings], [...items]);

  for (const hold of holds) {
    avatars.add(hold.owner.avatarID);
    items.add(hold.itemID);
  }

  const state: State = {
    avatars: rows.avatars([...avatars]),
    items: rows.items([...items]),
    holds,
    batches,
    balances: rows.balances([...avatars]),
    faucets: rows.faucets(feature, Math.floor(context.nowMs / 86_400_000)),
  };

  const resolved = {
    ...context,
    crafts,
    inUse: ports.readInUse([...items]),
    content: [...names].flatMap((name) => ports.readCounted(name) ?? []),
    grants: Array.from({ length: grants }, () => ports.createGrantID()),
  };

  const result = decideBatch(state, resolved, input);

  if (result.answer.kind === 'done') {
    writeChanges(tx, state, result.state);
  }

  return { answer: result.answer, before: state.faucets, after: result.state.faucets };
}
