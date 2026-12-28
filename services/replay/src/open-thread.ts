import type { FightThread } from '@vers/replay';

export function openThread(): FightThread {
  const worker = new Worker(new URL('replay-worker.ts', import.meta.url).href);

  const exited = Promise.withResolvers<void>();

  worker.addEventListener('close', () => {
    exited.resolve();
  });

  const run = <Answer>(request: unknown): Promise<Answer> => {
    const reply = Promise.withResolvers<Answer>();

    const fail = () => {
      reply.reject(new Error('Worker exited without a reply'));
    };

    worker.addEventListener('close', fail);
    worker.addEventListener('error', fail);

    worker.addEventListener('message', (event: MessageEvent<Answer>) => {
      reply.resolve(event.data);
    });

    worker.postMessage(request);

    return reply.promise;
  };

  return {
    play: (fight) => run({ fight }),
    playChains: (file, chains) => run({ chains: [file, chains] }),
    end: () => {
      worker.terminate();

      return exited.promise;
    },
  };
}
