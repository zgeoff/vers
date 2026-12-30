import { expect, test } from 'bun:test';
import { buildChain } from '../fixtures/build-chain';
import { buildStep, hashFact, hashStageState, hashStated } from '../index';

test('#hashFact covers the full revealed node', () => {
  const chain = buildChain();

  expect(hashFact(chain.fact)).toBe(chain.opening.facts[0].hash);
});

test('#hashStated puts records in canonical key order', () => {
  const chain = buildChain();

  expect(
    hashStated({
      ...chain.opening.stated,
      puts: [chain.opening.stated.puts[1], chain.opening.stated.puts[0]],
    }),
  ).toBe(chain.opening.result);
});

test.each([null, {}, { id: '0_0' }, { kind: 'revealed-node' }, { id: '0_0', kind: 5 }])(
  '#hashFact refuses a missing fact identity (%p)',
  (fact) => {
    expect(() => hashFact(fact)).toThrow();
  },
);

test('#hashFact refuses inherited identity fields that would be missing from the hash', () => {
  const prototype = { kind: 'revealed-node', id: '0_0' };

  Object.setPrototypeOf(prototype, null);

  const fact: unknown = Object.create(prototype);

  expect(() => {
    Reflect.apply(hashFact, undefined, [fact]);
  }).toThrow();
});

test.each([
  { atMs: -1 },
  { waves: -1 },
  { xp: '10' },
  { life: [null] },
  { life: [] },
  { life: [-1] },
  { life: Array.from({ length: 9 }, () => 1) },
  { end: 'bogus' },
  { drops: [{ enemy: 'wolf', count: -1 }] },
  {
    drops: [
      { enemy: 'wolf', count: 1 },
      { enemy: 'ant', count: 1 },
    ],
  },
  {
    drops: [
      { enemy: 'wolf', count: 1 },
      { enemy: 'wolf', count: 1 },
    ],
  },
])('#hashStageState refuses an invalid tally or outcome (%p)', (change) => {
  expect(() => {
    Reflect.apply(hashStageState, undefined, [{ ...buildChain().state, ...change }]);
  }).toThrow();
});

test('#hashStageState rejects malformed RNG state', () => {
  expect(() => hashStageState({ ...buildChain().state, rng: '0' })).toThrow();
});

test('#hashStageState excludes engine bookkeeping', () => {
  const chain = buildChain();
  const withQueue = { ...chain.state, queue: [1] };

  expect(hashStageState(withQueue)).toBe(chain.step.result);
});

test('#buildStep records the first step against the opening entry', () => {
  const chain = buildChain();

  expect(
    buildStep({
      atMs: 1200,
      openEntryID: chain.opening.id,
      previousID: chain.opening.id,
      result: chain.step.result,
    }),
  ).toStrictEqual(chain.step);
});

test.each([
  { atMs: 1201 },
  { openEntryID: buildChain().step.id },
  { previousID: buildChain().step.id },
  { result: buildChain().opening.result },
])('#buildStep binds each field (%p)', (change) => {
  const chain = buildChain();

  expect(buildStep({ ...chain.step, ...change }).id).not.toBe(chain.step.id);
});

test.each([-1, 0.5, NaN])('#buildStep refuses an invalid time (%p)', (atMs) => {
  const chain = buildChain();

  expect(() => buildStep({ ...chain.step, atMs })).toThrow();
});
