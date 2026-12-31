import { hashText } from './hash-text';

export function buildFightSeed(seed: string, index: number) {
  return hashText(`vers/workshop-fight/v1|${seed}|${index}`).slice(0, 32);
}
