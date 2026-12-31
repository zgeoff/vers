import type { GameAnswer, Run } from '../types';

export async function readAnswer<T>(
  run: Pick<Run, 'askToSignIn'>,
  answer: GameAnswer<T> | Promise<GameAnswer<T>>,
) {
  const result = await answer;

  if (result.kind === 'session-expired') {
    run.askToSignIn();
  }

  return result.kind === 'answered' ? result.value : null;
}
