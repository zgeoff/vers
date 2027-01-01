import invariant from 'tiny-invariant';
import { buildEncounterKinds } from './build-encounter-kinds';

export function getEncounterKind(name: string) {
  const kind = buildEncounterKinds().find((candidate) => candidate.kind === name);

  invariant(kind, `Unknown kind of fight: ${name}`);

  return kind;
}
