import { expect, test } from 'bun:test';
import { createReplies } from './create-replies';

test('it disarms unused delay without consuming the next recovery reply', async () => {
  const replies = createReplies();

  replies.armReply('delay-reply');
  replies.disarmDelay();

  const answer = replies.answer(3);

  expect(replies.delayed()).toBeFalse();

  const result = await answer;

  expect(result).toStrictEqual({ kind: 'answered', value: 3 });
});

test('it keeps an armed delay across ordinary releases and frees an outstanding answer', async () => {
  const replies = createReplies();

  replies.armReply('delay-reply');
  replies.releaseReply();

  const answer = replies.answer(7);

  expect(replies.delayed()).toBeTrue();

  replies.releaseReply();

  const result = await answer;

  expect(result).toStrictEqual({ kind: 'answered', value: 7 });
});
