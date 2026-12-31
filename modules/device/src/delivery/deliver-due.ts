import type { Run } from '../types';
import { queueRequest } from './queue-request';
import { readAnswer } from './read-answer';

// Sends an avatar's next request, unless a sign-in has to come first by the time its turn comes.
export function deliverDue(run: Run, avatarID: string) {
  return queueRequest(run, async () => {
    if (run.isSignInDue) {
      return 'no-answer' as const;
    }

    const answer = await run.writer.send(avatarID, async (input) => {
      const reply = await run.game.deliver(input);

      return readAnswer(run, reply);
    });

    run.isSignInDue ||= answer === 'history-unknown';

    return answer;
  });
}
