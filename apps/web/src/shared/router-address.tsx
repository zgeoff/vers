import { useRouter } from '@tanstack/react-router';
import type { GameAddress } from '@vers/game-client/address';
import { AddressContext } from '@vers/game-client/address';
import type { ReactNode } from 'react';
import { useMemo } from 'react';

export function RouterAddress(props: Readonly<{ children: ReactNode }>) {
  const router = useRouter();

  const address = useMemo<GameAddress>(
    () => ({
      buildHref: (path) => path,
      open: (path) => {
        router.navigate({ href: path });
      },
    }),
    [router],
  );

  return <AddressContext value={address}>{props.children}</AddressContext>;
}
