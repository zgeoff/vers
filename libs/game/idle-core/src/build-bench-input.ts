import { buildStateFromSeed } from '@vers/game-utils';
import type { EncounterContent } from '@vers/game-utils';
import { buildSimulationInput } from './core/build-simulation-input';
import type { SimulationInputSource } from './core/build-simulation-input';
import { ActivityFailureAction } from './types';

const SOURCE: SimulationInputSource = {
  avatarID: 'avatar-bench',
  buildSnapshot: { level: 5, xp: 0 },
  contentVersion: '1',
  encounterNode: { difficulty: 3 },
  id: 'activity-bench',
  seed: buildStateFromSeed(3_047_525_658),
};

const CONTENT: EncounterContent = {
  contentVersion: '1',
  archetypes: [
    {
      id: 'placeholder-brawler',
      name: 'World Map Enemy',
      baseLevel: 1,
      baseLife: 30,
      baseXP: 10,
      attackMin: 1,
      attackMax: 3,
      attackSpeed: 0.5,
    },
    {
      id: 'placeholder-skirmisher',
      name: 'World Map Skirmisher',
      baseLevel: 1,
      baseLife: 20,
      baseXP: 8,
      attackMin: 1,
      attackMax: 4,
      attackSpeed: 0.7,
    },
  ],
  pools: [
    {
      id: 'default',
      entries: [
        { archetypeID: 'placeholder-brawler', weight: 1 },
        { archetypeID: 'placeholder-skirmisher', weight: 1 },
      ],
    },
  ],
  tuning: {
    waveCountMin: 3,
    waveCountMax: 6,
    waveSizeMin: 3,
    waveSizeMax: 6,
    difficultyScalingFactor: 1,
  },
};

export function buildBenchInput(): ReturnType<typeof buildSimulationInput> {
  return buildSimulationInput(CONTENT, SOURCE, { failureAction: ActivityFailureAction.Retry });
}
