import { PortRefusalError } from './port-refusal-error';
import type { PortFailure, PortReply, PortRequest } from './types';

type AnswerCall = (name: string, args: ReadonlyArray<unknown>) => Promise<unknown>;

export function servePortCalls(port: MessagePort, answerCall: AnswerCall) {
  const running = new Map<number, Promise<void>>();

  let lastCall = 0;
  let stopping = false;

  const reply = async (request: PortRequest) => {
    try {
      if (stopping) {
        throw new PortRefusalError('failed');
      }

      const answer = await answerCall(request.name, request.args);

      port.postMessage({ kind: 'answered', id: request.id, answer } satisfies PortReply);
    } catch (error) {
      const why = pickFailure(error);

      if (why === 'failed' && !(error instanceof PortRefusalError)) {
        console.error('Port call failed', request.name, error);
      }

      port.postMessage({ kind: 'failed', id: request.id, why } satisfies PortReply);
    }
  };

  const forget = async (call: number, replying: Promise<void>) => {
    await replying;

    running.delete(call);
  };

  port.addEventListener('message', (event: MessageEvent<PortRequest | { kind: 'health' }>) => {
    if (event.data.kind === 'call') {
      lastCall += 1;

      const replying = reply(event.data);

      running.set(lastCall, forget(lastCall, replying));
    }
  });

  port.start();

  return {
    stop: async () => {
      stopping = true;

      await Promise.all(running.values());

      port.close();
    },
  };
}

function pickFailure(error: unknown): PortFailure {
  if (error instanceof PortRefusalError) {
    return error.why;
  }

  if (error instanceof Error && error.message === 'UNAUTHORIZED') {
    return 'unauthorized';
  }

  return error instanceof Error && error.message === 'NOT_FOUND' ? 'not-found' : 'failed';
}
