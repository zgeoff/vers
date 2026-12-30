import { NoReplyError } from '../no-reply-error';
import type { Unknown } from '../types';

export async function readAnswer<Answer>(call: Promise<Answer>): Promise<Answer | Unknown> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof NoReplyError) {
      return { kind: 'unknown' };
    }

    throw error;
  }
}
