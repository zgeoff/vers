import { formatDroppedItemID } from '@vers/chain';
import { rollItem } from '@vers/item';
import { buildDropRoll, buildRollStream } from '@vers/rolls';
import type { Drop, RollDropsInput } from './types';

export function rollDrops(input: RollDropsInput): ReadonlyArray<Drop> {
  const result: Array<Drop> = [];
  let number = 0;

  for (const group of input.drops) {
    const gives = input.content.drops.find((list) => list.enemy === group.enemy)?.gives;

    if (!gives) {
      number += group.count;
      continue;
    }

    for (let index = 0; index < group.count; index++, number++) {
      for (const line of gives) {
        const needs =
          line.needs === null ? null : input.marks.find((mark) => mark.name === line.needs);

        if (needs === undefined) {
          continue;
        }

        const rolls = buildRollStream(buildDropRoll(input.stageKey, number, line.name));

        if (rolls.rollRange(0, 999_999) >= line.chance) {
          continue;
        }

        if (line.kind === 'count') {
          result.push({
            kind: 'count',
            needs,
            count: { name: line.name, amount: rolls.rollRange(line.least, line.most) },
          });
        } else {
          const id = formatDroppedItemID(input.entryID, number, line.name);

          result.push({
            kind: 'item',
            needs,
            item: rollItem({ id, base: line.name, content: input.content.items, rolls }),
          });
        }
      }
    }
  }

  return result;
}
