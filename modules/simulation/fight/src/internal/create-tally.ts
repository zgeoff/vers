import type { Figure } from '@vers/report';
import invariant from 'tiny-invariant';
import type { StageTally } from '../types';
import type { Fighter } from './types';

export function createTally() {
  let xp = 0;

  const drops = new Map<string, number>();
  const figures = new Map<string, Figure>();

  const addFigure = (figure: Figure) => {
    const name = figure.name;
    const subject = figure.subject;
    const amount = figure.amount;
    const key = JSON.stringify([name, subject]);
    const sum = (figures.get(key)?.amount ?? 0) + amount;

    invariant(
      Number.isSafeInteger(amount) && amount >= 0 && Number.isSafeInteger(sum),
      'Invalid figure',
    );

    figures.set(key, { name, subject, amount: sum });
  };

  const kill = (enemy: Fighter) => {
    xp += enemy.xp;

    invariant(Number.isSafeInteger(xp), 'Inexact XP');
    addFigure({ name: 'fight/kills', subject: enemy.kind, amount: 1 });
  };

  const clear = (enemies: ReadonlyArray<Fighter>) => {
    for (const enemy of enemies) {
      drops.set(enemy.kind, (drops.get(enemy.kind) ?? 0) + 1);
    }
  };

  const read = (): StageTally => {
    const sortedDrops = [...drops];

    sortedDrops.sort(([left], [right]) => compare(left, right));

    const sortedFigures = [...figures.values()];

    sortedFigures.sort(
      (left, right) => compare(left.name, right.name) || compare(left.subject, right.subject),
    );

    return {
      xp,
      drops: sortedDrops.map(([enemy, count]) => ({ enemy, count })),
      figures: sortedFigures.map((figure) => ({
        name: figure.name,
        subject: figure.subject,
        amount: figure.amount,
      })),
    };
  };

  return { kill, clear, addFigure, read };
}

function compare(left: string, right: string) {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
}
