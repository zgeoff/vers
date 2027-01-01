import { ResourceBar } from '@vers/design-system';
import type { ReactNode } from 'react';

interface Props {
  readonly life: number;
  readonly maxLife: number;
  readonly tint: 'self' | 'normal' | 'world';
  readonly name?: string;
  readonly children?: ReactNode;
}

export function LifeReadout(props: Readonly<Props>) {
  // rounded up, so a fighter that still lives never shows 0
  const amount = `${Math.ceil(props.life)} / ${Math.ceil(props.maxLife)}`;

  return (
    <ResourceBar
      label={props.name ?? 'LIFE'}
      max={props.maxLife}
      tint={props.tint}
      value={props.life}
      valueLabel={props.name !== undefined && props.name !== '' ? `${amount} life` : amount}
    >
      {props.children}
    </ResourceBar>
  );
}
