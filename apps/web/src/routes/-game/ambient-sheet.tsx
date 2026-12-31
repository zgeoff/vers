import { useRouter } from '@tanstack/react-router';
import { GameSheet } from '@vers/game-client/layout';
import type { ReactNode } from 'react';

export function AmbientSheet(props: Readonly<{ children: ReactNode }>) {
  const router = useRouter();

  return (
    <GameSheet
      onClose={() => {
        router.navigate({ to: '/explore' });
      }}
    >
      {props.children}
    </GameSheet>
  );
}
