import { css, cva } from '@vers/styled-system/css';
import type { ReactNode } from 'react';

type ResourceBarTint = 'aether' | 'artisan' | 'enhanced' | 'normal' | 'self' | 'unique' | 'world';

const track = cva({
  base: {
    backgroundColor: 'bg.panelElevated',
    borderColor: 'border',
    borderRadius: '[999px]',
    borderWidth: '[1px]',
    overflow: 'hidden',
    position: 'relative',
    width: 'full',
  },
  defaultVariants: { size: 'md' },
  variants: {
    size: {
      md: { height: '[14px]' },
      sm: { height: '[4px]' },
    },
  },
});

const fill = cva({
  base: {
    height: 'full',
    left: '[0]',
    position: 'absolute',
    top: '[0]',
    // A vital only steps on discrete combat events, so easing the width change reads as the pool
    // draining rather than teleporting.
    transition: '[width 120ms linear]',
  },
  variants: {
    tint: {
      aether: { backgroundColor: 'accent.aether' },
      artisan: { backgroundColor: 'accent.rarity.artisan' },
      enhanced: { backgroundColor: 'accent.rarity.enhanced' },
      normal: { backgroundColor: 'accent.rarity.normal' },
      self: { backgroundColor: 'accent.self' },
      unique: { backgroundColor: 'accent.rarity.unique' },
      world: { backgroundColor: 'accent.world' },
    },
  },
});

const header = css({
  alignItems: 'baseline',
  display: 'flex',
  justifyContent: 'space-between',
  marginBottom: '1',
});

const labelText = css({
  color: 'text.muted',
  fontFamily: 'mono',
  fontSize: '2xs',
  fontWeight: 'bold',
  letterSpacing: '[0.1em]',
});

const valueText = css({
  color: 'text.primary',
  fontFamily: 'display',
  fontSize: '2xs',
  fontWeight: 'bold',
});

interface ResourceBarProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly label?: string;
  readonly max: number;
  readonly size?: 'md' | 'sm';
  readonly tint: ResourceBarTint;
  readonly value: number;
  readonly valueLabel?: string;
}

export function ResourceBar(props: Readonly<ResourceBarProps>) {
  const hasHeader = props.label !== undefined || props.valueLabel !== undefined;

  return (
    <div className={props.className}>
      {hasHeader ? (
        <div className={header}>
          <span className={labelText}>{props.label}</span>
          <span className={valueText}>{props.valueLabel}</span>
        </div>
      ) : null}
      <div className={track({ ...(props.size !== undefined && { size: props.size }) })}>
        <div
          className={fill({ tint: props.tint })}
          style={{ width: toWidth(props.value, props.max) }}
        />
        {props.children}
      </div>
    </div>
  );
}

function toWidth(value: number, max: number): string {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

  return `${pct}%`;
}
