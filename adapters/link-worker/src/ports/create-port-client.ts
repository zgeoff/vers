import type { Health } from '@vers/caller';
import type { PortReply, SendPortCall } from './types';

// counted across every client, because two of them can share a port and both hear each reply
let lastID = 0;

export function createPortClient(port: MessagePort, replyTimeoutMs: number): SendPortCall {
  const waiting = new Map<number, (reply: PortReply) => void>();

  port.addEventListener('message', (event: MessageEvent<PortReply | Health>) => {
    const reply = event.data;

    if ('id' in reply) {
      waiting.get(reply.id)?.(reply);
    }
  });

  port.start();

  return async (name, args) => {
    lastID += 1;

    const id = lastID;
    const answer = Promise.withResolvers<PortReply | { kind: 'no-reply' }>();

    port.postMessage({ kind: 'call', id, name, args });
    waiting.set(id, answer.resolve);

    const timer = setTimeout(() => {
      answer.resolve({ kind: 'no-reply' });
    }, replyTimeoutMs);

    const reply = await answer.promise;

    clearTimeout(timer);

    waiting.delete(id);

    return reply;
  };
}
