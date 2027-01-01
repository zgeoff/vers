import type { ReactNode } from 'react';
import { useSatelliteStore } from './use-satellite-store';

export function registerSatellite(id: string, element: ReactNode): void {
  useSatelliteStore.setState((state) => ({
    satellites: new Map(state.satellites).set(id, element),
  }));
}
