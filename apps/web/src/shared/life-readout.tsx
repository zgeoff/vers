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
  const amount = `${props.life} / ${props.maxLife}`;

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
