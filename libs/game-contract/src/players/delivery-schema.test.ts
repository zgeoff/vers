import { expect, test } from 'bun:test';
import { deliverySchema } from './delivery-schema';

function setupTest() {
  const id = '0'.repeat(64);

  const link = {
    kind: 'step' as const,
    step: { id, previousID: id, openEntryID: id, result: id, atMs: 7_200_001 },
  };

  const input = {
    avatarID: 'a',
    deviceID: 'd',
    historyID: 'h',
    links: [link],
    afterID: null,
    plan: null,
    rights: [{ itemID: 'sword', rightID: 'right' }],
  };

  return { input, link };
}

test('it leaves the length of a stage to the game', () => {
  const ctx = setupTest();

  expect(deliverySchema.parse(ctx.input)).toStrictEqual(ctx.input);
});

test('it refuses more than 500 links', () => {
  const ctx = setupTest();

  const result = deliverySchema.safeParse({
    ...ctx.input,
    links: Array.from({ length: 501 }, () => ctx.link),
  });

  expect(result.error?.issues).toMatchObject([{ code: 'too_big', path: ['links'] }]);
});

test('it refuses the ID of a right over 64 characters', () => {
  const ctx = setupTest();

  const result = deliverySchema.safeParse({
    ...ctx.input,
    rights: [{ itemID: 'sword', rightID: 'r'.repeat(65) }],
  });

  expect(result.error?.issues).toMatchObject([{ code: 'too_big', path: ['rights', 0, 'rightID'] }]);
});

test('it refuses a request over 256 KiB, counted in bytes', () => {
  const ctx = setupTest();

  const result = deliverySchema.safeParse({
    ...ctx.input,
    links: [],
    deviceID: 'é'.repeat(131_072),
  });

  expect(result.error?.issues).toMatchObject([{ code: 'custom', path: [] }]);
});
