import type { GameAnswer, Run } from '../types';

export async function readAnswer<T>(
  run: Pick<Run, 'askToSignIn' | 'askToUpdate' | 'setOffline'>,
  answer: GameAnswer<T> | Promise<GameAnswer<T>>,
) {
  const result = await answer;

  run.setOffline(result.kind === 'no-answer');

  if (result.kind === 'session-expired') {
    run.askToSignIn();
  }

  if (result.kind === 'app-outdated') {
    run.askToUpdate();
  }

  return result.kind === 'answered' ? result.value : null;
}
