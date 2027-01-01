import { expect, test } from 'bun:test';
import { pickRetryAnswer } from './pick-retry-answer';

test.each([
  { name: 'one avatar', input: { avatar: 'sage' }, retried: ['sage'] },
  { name: 'every avatar on a version', input: { version: 8 }, retried: ['sage', 'ash'] },
])('it retries $name', (row) => {
  const holds = [
    { avatarID: 'sage', version: 8 },
    { avatarID: 'rue', version: 7 },
    { avatarID: 'ash', version: 8 },
  ];

  expect(pickRetryAnswer(holds, row.input)).toStrictEqual({
    kind: 'retried',
    retried: row.retried,
  });
});

test.each([{ avatar: 'ash' }, { version: 7 }])('it names what is held when %j is not', (input) => {
  expect(pickRetryAnswer([{ avatarID: 'sage', version: 8 }], input)).toStrictEqual({
    kind: 'not-held',
    held: [{ avatarID: 'sage', version: 8 }],
  });
});
