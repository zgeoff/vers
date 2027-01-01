import { css } from '@vers/styled-system/css';
import type { ContentWords, Goods } from './types';

interface CountListProps {
  readonly goods: Goods;
  readonly titles: ContentWords['titles'];
}

const counts = css({ columnGap: '6', display: 'flex', flexWrap: 'wrap', rowGap: '2' });
const countTitle = css({ color: 'text.muted', fontSize: 'sm' });
const countAmount = css({ fontSize: 'xl', fontWeight: 'semibold' });

// How much the player has of each counted thing among the titles, such as gold.
export function CountList(props: Readonly<CountListProps>) {
  const counted = props.titles.filter((title) => title.kind === 'counted');

  return (
    <dl className={counts}>
      {counted.map((thing) => (
        <div key={thing.name}>
          <dt className={countTitle}>{thing.title}</dt>
          <dd className={countAmount}>
            {(
              props.goods.account.counts.find((count) => count.name === thing.name)?.amount ?? 0
            ).toLocaleString('en')}
          </dd>
        </div>
      ))}
    </dl>
  );
}
