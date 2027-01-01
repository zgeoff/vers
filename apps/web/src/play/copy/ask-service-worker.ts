import type { Clock } from '@zgeoff/std';
import type { CopyQuestion, CopyWorker } from './types';

const ANSWER_LIMIT_MS = 5000;

// A worker that gives no answer in time counts as a no, as one that another build wrote may.
export function askServiceWorker(
  clock: Pick<Clock, 'schedule'>,
  worker: Pick<CopyWorker, 'postMessage'>,
  question: CopyQuestion,
): Promise<boolean> {
  const channel = new MessageChannel();

  const answered = Promise.withResolvers<boolean>();

  const finish = (answer: boolean) => {
    cancel();

    channel.port1.close();
    answered.resolve(answer);
  };

  const cancel = clock.schedule(() => {
    finish(false);
  }, ANSWER_LIMIT_MS);

  channel.port1.addEventListener('message', (event) => {
    finish(event.data === true);
  });

  channel.port1.start();
  worker.postMessage(question, [channel.port2]);

  return answered.promise;
}
