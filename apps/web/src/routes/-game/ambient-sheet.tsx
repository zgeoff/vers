import type { ReactNode } from 'react';
import { GameSheet } from '../../shared/game-sheet';

export function AmbientSheet(props: Readonly<{ children: ReactNode }>) {
  return <GameSheet home="/explore">{props.children}</GameSheet>;
}
