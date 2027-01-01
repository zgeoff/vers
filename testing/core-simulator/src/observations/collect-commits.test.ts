import { expect, test } from 'bun:test';
import { collectCommits } from './collect-commits';

test('it joins a report only to its own committed settlement', () => {
  const commits = collectCommits();
  const report = { stream: 'play', avatarID: 'a', number: 1, worn: [], figures: [] };
  const row = { kind: 'report', avatar: 'a', id: 1, value: JSON.stringify(report) };

  commits.record([row, { kind: 'paid', avatar: 'a', id: 'first', value: 5 }]);
  commits.record([{ ...row, id: 2, value: JSON.stringify({ ...report, number: 2 }) }]);
  commits.record([{ kind: 'paid', avatar: 'a', id: 'second', value: 10 }]);

  expect(commits.reports.map((entry) => entry.closeID)).toStrictEqual(['first', null]);
  expect(commits.settlements.map((entry) => entry.xp)).toStrictEqual([5, 10]);
});

test('it checks both the committed history and the active history for each link', () => {
  const commits = collectCommits();

  commits.record([{ kind: 'link', history: 'expired', id: 'step', value: null }]);

  expect(commits.accepted).toStrictEqual([{ linkID: 'step', history: 'expired', live: null }]);
});

test('it counts actual new clear transitions independently of proof expectations', () => {
  const commits = collectCommits();
  const node = { kind: 'node', avatar: 'a', id: '0_x', value: '{"isCleared":true}' };
  const paid = { kind: 'paid', history: 'closes', avatar: 'a', id: 'first', value: 1 };

  commits.record([paid, node]);
  commits.record([{ ...paid, id: 'second' }, node]);

  expect(commits.clears).toStrictEqual([
    { avatarID: 'a', closeID: 'first', place: 0 },
    { avatarID: 'a', closeID: 'second', place: null },
  ]);
});
