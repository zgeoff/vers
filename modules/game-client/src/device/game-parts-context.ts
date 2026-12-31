import { createContext } from 'react';
import type { GameParts } from './types';

export const GamePartsContext = createContext<GameParts | null>(null);
