import { useRouter } from '@tanstack/react-router';
import { Sheet } from '@vers/design-system';
import type { ReactNode } from 'react';

export function GameSheet(props: Readonly<{ children: ReactNode; home: '/' | '/explore' }>) {
  const router = useRouter();

  return (
    <Sheet
      label="Game panel"
      open
      onOpenChange={(open) => {
        if (!open) {
          router.navigate({ to: props.home });
        }
      }}
    >
      {props.children}
    </Sheet>
  );
}
