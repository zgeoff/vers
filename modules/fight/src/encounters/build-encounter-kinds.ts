import * as kinds from './index';

export function buildEncounterKinds() {
  return Object.values(kinds).map((kind) => kind());
}
