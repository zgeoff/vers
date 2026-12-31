import type { Entries } from '../types';
import { buildChooseSkill } from './build-choose-skill';
import { buildCloseStage } from './build-close-stage';
import { buildOpenStage } from './build-open-stage';
import { buildWear } from './build-wear';

type EntryBuilders = { readonly [Kind in keyof Entries]: () => Entries[Kind] };

// A rule's input checks take about as long to build as a short fight takes to play, so a caller
// builds only the rule that it uses.
export function buildEntries(): EntryBuilders {
  return {
    'open-stage': buildOpenStage,
    'close-stage': buildCloseStage,
    wear: buildWear,
    'choose-skill': buildChooseSkill,
  };
}
