import type { GameAnswer } from '../types';

export async function readAnswer<T>(answer: GameAnswer<T> | Promise<GameAnswer<T>>) {
  const result = await answer;

  return result.kind === 'answered' ? result.value : null;
}
