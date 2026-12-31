import { Button } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { NumberInput } from '../common/number-input';
import { buildStartRange } from '../range/build-start-range';
import { setNumber, setRange } from '../state';
import type { NumberRow } from './group-numbers';

const line = css({
  alignItems: 'center',
  display: 'grid',
  gap: '3',
  gridTemplateColumns: '[1fr auto auto]',
  paddingY: '1',
});

const note = css({ color: 'text.emphasis', fontSize: 'xs' });

interface Props {
  readonly group: string;
  readonly row: NumberRow;
}

export function NumberLine(props: Props) {
  const row = props.row;
  const live = row.live;
  const isChanged = live !== row.value;

  return (
    <div className={line}>
      <div className={css({ minWidth: '0' })}>
        <div className={css({ fontSize: 'sm' })} title={row.path}>
          {row.label}
        </div>
        {isChanged && (
          <div className={note}>
            {live === null ? 'Not in the live content' : `Live has ${live.toLocaleString('en')} `}
            {live !== null && (
              <button
                aria-label={`Reset ${props.group} ${row.label}`}
                className={css({ cursor: '[pointer]', textDecoration: 'underline' })}
                onClick={() => {
                  setNumber(row.path, live);
                }}
                type="button"
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>
      <NumberInput
        label={`${props.group} ${row.label}`}
        onChange={(value) => {
          setNumber(row.path, value);
        }}
        value={row.value}
      />
      <Button
        aria-label={`Try a range of ${props.group} ${row.label}`}
        onClick={() => {
          setRange(buildStartRange(row.path, row.value));
        }}
        size="sm"
        type="button"
      >
        Range
      </Button>
    </div>
  );
}
