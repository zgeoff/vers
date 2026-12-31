import { css } from '@vers/styled-system/css';
import type { CompareAnswer } from '@vers/workshop-contract';
import { setWatchedFight } from '../state';
import type { Side } from '../state';

const row = css({ color: 'text.muted', fontSize: 'sm' });
const link = css({ color: 'text.primary', cursor: '[pointer]', textDecoration: 'underline' });

interface Props {
  readonly label: string;
  readonly side: Side;
  readonly wins: CompareAnswer['onlyFirstWon'];
}

// Fights that the change flipped, which show best what it does.
export function FightLinks(props: Props) {
  if (props.wins.count === 0) {
    return null;
  }

  return (
    <p className={row}>
      {props.label} {props.wins.count.toLocaleString('en')}. Watch one:{' '}
      {props.wins.fights.map((fight, index) => (
        <span key={fight}>
          {index > 0 && ', '}
          <button
            className={link}
            onClick={() => {
              setWatchedFight({ side: props.side, fight });
            }}
            type="button"
          >
            fight {fight}
          </button>
        </span>
      ))}
    </p>
  );
}
