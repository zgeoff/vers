import { cva } from '@vers/styled-system/css';

type StatusKind = 'buff' | 'debuff';

const pill = cva({
  base: {
    alignItems: 'center',
    borderRadius: '[6px]',
    borderWidth: '[1px]',
    color: 'text.primary',
    display: 'inline-flex',
    fontFamily: 'mono',
    fontSize: '2xs',
    fontWeight: 'bold',
    height: '[20px]',
    justifyContent: 'center',
    letterSpacing: '[0.02em]',
    width: '[20px]',
  },
  variants: {
    kind: {
      buff: { backgroundColor: '[rgba(45,212,191,0.08)]', borderColor: 'accent.world' },
      debuff: { backgroundColor: '[rgba(251,113,133,0.08)]', borderColor: 'accent.enemy' },
    },
  },
});

interface StatusPillProps {
  readonly kind: StatusKind;
  readonly name: string;
}

export function StatusPill(props: Readonly<StatusPillProps>) {
  return (
    <span className={pill({ kind: props.kind })} title={props.name}>
      {toGlyph(props.name)}
    </span>
  );
}

function toGlyph(name: string): string {
  return name.trim().slice(0, 2).toUpperCase();
}
