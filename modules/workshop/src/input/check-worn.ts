import type { Issue } from '@vers/play/content-check';
import type { ContentDocument } from '@vers/rules';
import type { WorkshopBuild } from '@vers/workshop-contract';
import { createInputError } from './create-input-error';
import type { FightBuild } from './types';

// Makes the items that a build wears out of the content, so a change to an item's numbers reaches
// the fight.
export function checkWorn(
  content: ContentDocument,
  worn: WorkshopBuild['worn'],
  field = 'build',
): FightBuild['worn'] {
  return Object.entries(worn).map(([slotID, item]) => {
    const path = [field, 'worn', slotID];
    const slots = content.gear.slots;
    const bases = content.items.bases;
    const slot = slots.find((candidate) => candidate.id === slotID);

    if (!slot) {
      throw createNameError(
        path,
        'slot',
        slots.map((candidate) => candidate.id),
      );
    }

    const base = bases.find((candidate) => candidate.name === item.base);

    // the rules take off an item that its slot doesn't take, so the fight would ignore it
    if (!base || !slot.takes.includes(base.class)) {
      const fitting = bases.filter((candidate) => slot.takes.includes(candidate.class));

      throw createNameError(
        [...path, 'base'],
        `item for the slot ${slotID}`,
        fitting.map((candidate) => candidate.name),
      );
    }

    const affixLines = item.affixes.map((name, index) => {
      const affix = content.items.affixes.find((candidate) => candidate.name === name);

      if (!affix) {
        throw createNameError(
          [...path, 'affixes', index],
          'affix',
          content.items.affixes.map((candidate) => candidate.name),
        );
      }

      const line = affix.line;

      return { stat: line.stat, amount: Math.floor((line.least + line.most) / 2) };
    });

    const id = `worn:${slotID}`;

    return {
      slot: slotID,
      fact: {
        kind: 'wear',
        id,
        class: base.class,
        lines: [...base.lines, ...affixLines],
        rightID: id,
      },
    };
  });
}

function createNameError(path: Issue['path'], what: string, names: ReadonlyArray<string>) {
  return createInputError([
    { path, message: `The content has no such ${what}. Use one of: ${names.join(', ')}` },
  ]);
}
