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
  const life = Math.ceil(props.life);
  const maxLife = Math.ceil(props.maxLife);
  const amount = `${life} / ${maxLife}`;

  return (
    <ResourceBar
      label={props.name ?? 'LIFE'}
      max={maxLife}
      tint={props.tint}
      value={life}
      valueLabel={props.name !== undefined && props.name !== '' ? `${amount} life` : amount}
    >
      {props.children}
    </ResourceBar>
  );
}
