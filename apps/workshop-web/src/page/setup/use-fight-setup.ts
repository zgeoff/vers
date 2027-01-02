import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { Content } from '@vers/workshop-contract';
import { api } from '../api';
import { useWorkshopStore } from '../state';
import { pickPlace } from './pick-place';
import { pickWorn } from './pick-worn';

// The fight that every panel plays, once the draft's pools and activities are known.
export function useFightSetup(content: Content) {
  const setup = useWorkshopStore((state) => state.setup);

  const shown = useQuery(
    api.content.show.queryOptions({ input: { content }, placeholderData: keepPreviousData }),
  );

  const input = shown.data
    ? {
        ...pickPlace(setup, shown.data),
        stage: setup.stage,
        difficulty: setup.difficulty,
        build: { level: setup.level, worn: pickWorn(setup.worn, shown.data) },
        seed: setup.seed,
      }
    : null;

  return { shown: shown.data, error: shown.error, input, fights: setup.fights };
}

export type FightSetup = ReturnType<typeof useFightSetup>;
