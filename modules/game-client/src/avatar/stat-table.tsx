import { css, cx } from '@vers/styled-system/css';
import type { StatRow } from './types';

const table = css({ width: 'full' });

const cell = css({
  borderBottomWidth: '[1px]',
  borderColor: 'border.subtle',
  paddingY: '1',
  textAlign: 'right',
  _first: { textAlign: 'left' },
});

const head = css({ color: 'text.muted', fontSize: 'sm', fontWeight: 'normal' });
const changed = css({ color: 'accent.world', fontWeight: 'bold' });

interface StatTableProps {
  readonly rows: ReadonlyArray<StatRow>;
}

export function StatTable(props: Readonly<StatTableProps>) {
  const isFighting = props.rows.some((row) => row.running !== null);

  return (
    <table className={table}>
      <thead>
        <tr>
          <th className={cx(cell, head)} scope="col">
            Stat
          </th>
          {isFighting && (
            <th className={cx(cell, head)} scope="col">
              This fight
            </th>
          )}
          <th className={cx(cell, head)} scope="col">
            Next fight
          </th>
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <tr key={row.label}>
            <th className={cx(cell, head)} scope="row">
              {row.label}
            </th>
            {isFighting && <td className={cell}>{row.running}</td>}
            <td className={cx(cell, isFighting && row.running !== row.next && changed)}>
              {row.next}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
