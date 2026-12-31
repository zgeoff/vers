import type { Entries } from '../types';
import { buildChooseSkill } from './build-choose-skill';
import { buildCloseStage } from './build-close-stage';
import { buildOpenStage } from './build-open-stage';
import { buildWear } from './build-wear';

export function buildEntries(): Entries {
  return {
    'open-stage': buildOpenStage(),
    'close-stage': buildCloseStage(),
    wear: buildWear(),
    'choose-skill': buildChooseSkill(),
  };
}
