import { useContext } from 'react';
import invariant from 'tiny-invariant';
import { GamePartsContext } from './game-parts-context';

export function useGameParts() {
  const parts = useContext(GamePartsContext);

  invariant(parts, 'a screen reads the parts that the app mounted the game with');

  return parts;
}
