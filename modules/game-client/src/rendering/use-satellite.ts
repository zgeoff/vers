import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { registerSatellite } from './register-satellite';
import { removeSatellite } from './remove-satellite';

export function useSatellite(id: string, element: ReactNode): void {
  useEffect(() => {
    registerSatellite(id, element);
  });

  useEffect(
    () => () => {
      removeSatellite(id);
    },
    [id],
  );
}
