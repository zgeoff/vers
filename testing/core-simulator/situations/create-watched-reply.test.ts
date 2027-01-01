import { expect, test } from 'bun:test';
import { createWatchedReply } from './create-watched-reply';

test('it calls back only once the reader has taken the whole body', async () => {
  let reads = 0;

  const reply = await createWatchedReply(Response.json({ xp: 45 }, { status: 201 }), () => {
    reads += 1;
  });

  const before = reads;

  const body: unknown = await reply.json();

  expect({ before, after: reads, status: reply.status, body }).toStrictEqual({
    before: 0,
    after: 1,
    status: 201,
    body: { xp: 45 },
  });
});
