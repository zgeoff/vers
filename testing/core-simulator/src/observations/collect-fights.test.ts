import { expect, test } from 'bun:test';
import { collectFights } from './collect-fights';

function setupTest() {
  const unread = { body: null, facts: [], result: '', deviceAtMs: 0 };

  const shared = {
    ...unread,
    avatarID: 'sage',
    historyID: 'h',
    version: 1,
    kind: 'stage' as const,
  };

  const idle = { core: { xp: 0 }, puts: [], pay: null };
  const opens = { ...shared, role: 'opens' as const, playedMs: 0, stated: idle };
  const closes = { ...shared, role: 'closes' as const, playedMs: 900 };
  const first = { key: { id: '0_0' }, value: { isCleared: true } };
  const second = { key: { id: '1_0' }, value: { isCleared: true } };

  return { opens, closes, first, second };
}

test('it pays each of two devices from the entry that both played on from', () => {
  const ctx = setupTest();

  const entries = [
    { ...ctx.opens, id: 'a', previousID: 'h' },
    {
      ...ctx.closes,
      id: 'a-end',
      previousID: 'a',
      stated: { core: { xp: 40 }, puts: [ctx.first], pay: null },
    },
    { ...ctx.opens, id: 'b', previousID: 'a-end' },
    {
      ...ctx.closes,
      id: 'b-end',
      previousID: 'b',
      stated: { core: { xp: 90 }, puts: [ctx.first, ctx.second], pay: null },
    },
    { ...ctx.opens, id: 'c', previousID: 'a-end' },
    {
      ...ctx.closes,
      id: 'c-end',
      previousID: 'c',
      stated: { core: { xp: 65 }, puts: [ctx.first], pay: null },
    },
  ];

  const links = entries.map((entry) => ({ kind: 'entry' as const, entry }));

  const found = collectFights([
    { device: 'laptop', write: { links: links.slice(0, 4) } },
    { device: 'phone', write: { links: links.slice(4) } },
  ]);

  expect(found.closes).toStrictEqual([
    { avatarID: 'sage', closeID: 'a-end', xp: 40, clear: 0, reportID: '1' },
    { avatarID: 'sage', closeID: 'b-end', xp: 50, clear: 1, reportID: '2' },
    { avatarID: 'sage', closeID: 'c-end', xp: 25, clear: null, reportID: '2' },
  ]);
});

test('it gives a fight that is still open to the device that began it', () => {
  const ctx = setupTest();
  const entry = { ...ctx.opens, id: 'a', previousID: 'h' };
  const found = collectFights([{ device: 'phone', write: { links: [{ kind: 'entry', entry }] } }]);

  expect(found.fights).toStrictEqual([
    {
      avatarID: 'sage',
      closeID: 'a',
      device: 'phone',
      historyID: 'h',
      isOpen: true,
      playedMs: 0,
    },
  ]);
});

test('it gives a fight that another device ended to the device that ended it', () => {
  const ctx = setupTest();
  const start = { ...ctx.opens, id: 'a', previousID: 'h' };

  const end = {
    ...ctx.closes,
    id: 'a-end',
    previousID: 'a',
    stated: { core: { xp: 40 }, puts: [], pay: null },
  };

  const found = collectFights([
    { device: 'laptop', write: { links: [{ kind: 'entry', entry: start }] } },
    { device: 'phone', write: { links: [{ kind: 'entry', entry: end }] } },
  ]);

  expect(found.fights.map((fight) => [fight.device, fight.closeID])).toStrictEqual([
    ['phone', 'a-end'],
  ]);
});
