import { Sheet } from '@vers/design-system';
import type { ReactNode } from 'react';

interface GameSheetProps {
  readonly children: ReactNode;
  readonly onClose: () => void;
}

export function GameSheet(props: Readonly<GameSheetProps>) {
  return (
    <Sheet
      label="Game panel"
      open
      onOpenChange={(open) => {
        if (!open) {
          props.onClose();
        }
      }}
    >
      {props.children}
    </Sheet>
  );
}
