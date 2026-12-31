import { useRouter, useRouterState } from '@tanstack/react-router';
import type { GameAddress } from '@vers/game-client/address';
import { AddressContext } from '@vers/game-client/address';
import type { ReactNode } from 'react';
import { useMemo } from 'react';

export function RouterAddress(props: Readonly<{ children: ReactNode }>) {
  const router = useRouter();
  const current = useRouterState({ select: (state) => state.location.pathname });

  const address = useMemo<GameAddress>(
    () => ({
      current,
      buildHref: (path) => path,
      open: (path) => {
        router.navigate({ href: path });
      },
    }),
    [current, router],
  );

  return <AddressContext value={address}>{props.children}</AddressContext>;
}
