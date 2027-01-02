import { expect, test } from 'bun:test';
import { formatAnswer } from './format-answer';
import { buildMockQuest } from './test-utils/build-mock-quest';

test.each([
  { answer: { kind: 'taken' }, text: /^You took “Kill 5 wolves”/u },
  { answer: { kind: 'done', moved: [] }, text: /^You took “Kill 5 wolves”/u },
  { answer: { kind: 'unknown' }, text: /still shows its Take button.*press it again/u },
  { answer: { kind: 'no-such-quest' }, text: /is gone/u },
] as const)('it says $text for $answer to a take', (row) => {
  expect(formatAnswer(buildMockQuest(), row.answer)).toMatch(row.text);
});

test.each([
  { answer: { kind: 'done', moved: [] }, text: /finished.*got 25 gold/u },
  { answer: { kind: 'unknown' }, text: /is paid once it shows Done.*can't pay twice/u },
  { answer: { kind: 'not-finished' }, text: /isn't finished yet/u },
  { answer: { kind: 'not-taken' }, text: /^Take “Kill 5 wolves” first/u },
  { answer: { kind: 'refused', why: 'over-daily-limit' }, text: /after midnight UTC/u },
  { answer: { kind: 'refused', why: 'too-much' }, text: /Spend some gold/u },
  { answer: { kind: 'refused', why: 'too-little' }, text: /\(too-little\)/u },
] as const)('it says $text for $answer to a claim', (row) => {
  expect(formatAnswer(buildMockQuest({ state: 'taken' }), row.answer)).toMatch(row.text);
});

test.each([
  { answer: { kind: 'not-finished' }, text: /don't have what.*asks for yet/u },
  { answer: { kind: 'cancelled' }, text: /^You handed in nothing/u },
  { answer: { kind: 'in-use', untilMs: null }, text: /in use.*in a moment/u },
] as const)('it says $text for $answer to a hand-in', (row) => {
  const quest = buildMockQuest({
    state: 'taken',
    task: { kind: 'hand-in', amount: 5, name: 'wolf-claw', mark: null },
  });

  expect(formatAnswer(quest, row.answer)).toMatch(row.text);
});
