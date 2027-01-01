import { Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useEffect, useState } from 'react';
import { useAccountID } from '../../device/reads/use-account-id';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { usePlayStore } from '../../device/state/use-play-store';
import { useGameParts } from '../../device/use-game-parts';
import { collectPlayNews } from './collect-play-news';

// clear of the sheet's close button
const lines = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '1',
  paddingLeft: '6',
  paddingRight: '16',
  paddingTop: '4',
});

// the lines above a screen that say how play goes on this device
export function PlayNews() {
  const status = usePlayStore((state) => state.status);
  const avatar = useSavedAvatar().data;
  const accountID = useAccountID();
  const nowMs = useNow();

  // what was read for the account before stays until the next read
  const summary = avatar?.identity.accountID === accountID ? avatar?.summary : undefined;

  if (!status) {
    return null;
  }

  // a time away before this one can still wait for the player to read its news
  const awayID = summary?.absence?.id;

  const news = collectPlayNews({
    status,
    nowMs,
    fights: summary?.closes.filter((close) => close.absenceID === awayID).length ?? 0,
    levels: summary?.levelUps.find((levelUp) => levelUp.absenceID === awayID)?.count ?? 0,
  });

  return news.length === 0 ? null : (
    <div className={lines} data-testid="play-news">
      {news.map((line) => (
        <Text key={line}>{line}</Text>
      ))}
    </div>
  );
}

const TICK_MS = 1000;

function useNow(): number {
  const clock = useGameParts().clock;
  const [nowMs, setNowMs] = useState(() => clock.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(clock.now());
    }, TICK_MS);

    return () => {
      clearInterval(timer);
    };
  }, [clock]);

  return nowMs;
}
