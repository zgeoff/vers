// two fights that start from the same position share their hashes, so a step is known by both
export function buildStepKey(fightID: string, hash: string): string {
  return `${fightID}/${hash}`;
}
