import { createPortClient } from './ports/create-port-client';
import type { SendPortCall } from './ports/types';

export type PageClient<Calls> = {
  readonly [Name in keyof Calls]: Calls[Name] extends (
    player: infer _Player,
    ...args: infer Args
  ) => Promise<infer Value>
    ? (...args: Args) => Promise<PageAnswer<Value>>
    : never;
};

const REPLY_TIMEOUT_MS = 15_000;

export function createPageClient<Calls>(
  port: MessagePort,
  names: Readonly<Record<keyof Calls, unknown>>,
  replyTimeoutMs?: number,
): PageClient<Calls>;

export function createPageClient(
  port: MessagePort,
  names: Readonly<Record<string, unknown>>,
  replyTimeoutMs: number = REPLY_TIMEOUT_MS,
) {
  const send = createPortClient(port, replyTimeoutMs);

  return Object.fromEntries(
    Object.keys(names).map((name) => [
      name,
      (...args: ReadonlyArray<unknown>) => sendPageCall(send, name, args),
    ]),
  );
}

type PageAnswer<Value> =
  | { readonly kind: 'answered'; readonly value: Value }
  | { readonly kind: 'no-answer' | 'not-found' | 'session-expired' };

async function sendPageCall(
  send: SendPortCall,
  name: string,
  args: ReadonlyArray<unknown>,
): Promise<PageAnswer<unknown>> {
  try {
    const reply = await send(name, args);

    if (reply.kind === 'answered') {
      return { kind: 'answered', value: reply.answer };
    }

    if (reply.kind === 'failed' && reply.why === 'unauthorized') {
      return { kind: 'session-expired' };
    }

    if (reply.kind === 'failed' && reply.why === 'not-found') {
      return { kind: 'not-found' };
    }

    return { kind: 'no-answer' };
  } catch {
    return { kind: 'no-answer' };
  }
}
