import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import type { Report } from '@vers/report';
import { countKills } from './count-kills';
import type { QuestRow } from './types';

function setupTest(rows: Readonly<Record<string, QuestRow>>) {
  const kept = new Map(Object.entries(rows));

  const sent: Array<unknown> = [];

  const read = (playedAtMs: number, kills: number) => {
    const report: Report = {
      stream: 'play',
      avatarID: 'ada',
      number: 1,
      playedAtMs,
      worn: [],
      figures: [
        { name: 'fight/kills', subject: 'wolf', amount: kills },
        { name: 'fight/kills', subject: 'bear', amount: 9 },
        { name: 'play/xp', subject: 'trade', amount: 5 },
      ],
    };

    countKills(report, {
      rows: {
        read: unbuilt,
        list: unbuilt,
        update: unbuilt,
        updateAll: (change) => {
          for (const [id, row] of kept) {
            kept.set(id, change(row, id) ?? row);
          }
        },
      },
      sendReport: (figures) => {
        sent.push(...figures);
      },
    });
  };

  return { read, kept, sent };
}

test('it counts the wolves of a fight played after the quest was taken', () => {
  const ctx = setupTest({ 'five-wolves': { takenAtMs: 10, kills: 1, isPaid: false } });

  ctx.read(10, 2);
  ctx.read(11, 3);

  expect(ctx.kept.get('five-wolves')?.kills).toBe(4);
  expect(ctx.sent).toStrictEqual([]);
});

test('it tells of a finished quest once', () => {
  const ctx = setupTest({
    'five-wolves': { takenAtMs: 10, kills: 4, isPaid: false },
    'ten-wolves': { takenAtMs: 10, kills: 4, isPaid: false },
  });

  ctx.read(11, 2);
  ctx.read(12, 2);

  expect(ctx.sent).toStrictEqual([{ name: 'quests/finished', subject: 'five-wolves', amount: 1 }]);
});

test('it counts nothing for a quest that asks for goods', () => {
  const row = { takenAtMs: 10, kills: 0, isPaid: false };
  const ctx = setupTest({ 'five-claws': row });

  ctx.read(11, 5);

  expect(ctx.kept.get('five-claws')).toStrictEqual(row);
});
