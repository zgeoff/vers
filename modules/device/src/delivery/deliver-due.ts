import type { PlayPorts, Run } from '../types';
import { queueRequest } from './queue-request';
import { readAnswer } from './read-answer';

// Sends an avatar's next request, unless a sign-in has to come first by the time its turn comes.
export function deliverDue(ports: PlayPorts, run: Run, avatarID: string) {
  return queueRequest(run, async () => {
    if (run.isSignInDue) {
      return 'no-answer' as const;
    }

    const answer = await run.writer.send(avatarID, async (input) => {
      const reply = await ports.game.deliver(input);

      if (run.writer.current() && !run.signal.aborted && reply.kind === 'app-outdated') {
        ports.app.requestUpdate();
      }

      return readAnswer(run, reply);
    });

    run.isSignInDue ||= answer === 'history-unknown';

    return answer;
  });
}
