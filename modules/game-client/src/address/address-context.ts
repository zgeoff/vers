import { createContext } from 'react';
import type { GameAddress } from './types';

export const AddressContext = createContext<GameAddress | null>(null);
