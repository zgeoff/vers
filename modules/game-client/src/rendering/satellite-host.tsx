import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { useSatelliteStore } from './use-satellite-store';

export function SatelliteHost(): ReactNode {
  const satellites = useSatelliteStore((state) => state.satellites);

  if (satellites.size === 0) {
    return null;
  }

  return [...satellites.entries()].map(([id, element]) => <Fragment key={id}>{element}</Fragment>);
}
