import type { ReplyWrite } from '../types';

export function buildReply(kind: 'landed' | 'resend', lastStoredID: string): ReplyWrite['reply'] {
  return {
    lastStoredID,
    planNumber: 0,
    news: {
      settledID: null,
      marks: [],
      isHeld: false,
      versions: [],
      timeLeftMs: null,
      askAgainMs: null,
    },
    outcome: { kind },
  };
}
