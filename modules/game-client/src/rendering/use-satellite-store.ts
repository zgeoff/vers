import type { ReactNode } from 'react';
import { create } from 'zustand';

interface SatelliteStoreState {
  readonly satellites: ReadonlyMap<string, ReactNode>;
}

export const useSatelliteStore = create<SatelliteStoreState>(() => ({
  satellites: new Map(),
}));
