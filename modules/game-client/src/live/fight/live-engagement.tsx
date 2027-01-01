import { Text } from '@vers/design-system';
import type { ReactNode } from 'react';
import { useContent } from '../../device/reads/use-content';
import { usePlayStore } from '../../device/state/use-play-store';
import type { CurrentRun } from '../../device/types';
import { EngagementView, MissionHeader } from '../../fight';
import { buildFightUnits } from './build-fight-units';
import { formatProgress } from './format-progress';
import { pickShownFrame } from './pick-shown-frame';

interface LiveEngagementProps {
  readonly avatarName: string;
  readonly lastFight: ReactNode;
  readonly onEndRun: () => void;
  readonly run: CurrentRun;
}

export function LiveEngagement(props: Readonly<LiveEngagementProps>) {
  const content = useContent().data;
  const titles = content?.titles ?? [];
  const watched = usePlayStore((state) => state.watched);
  const swings = usePlayStore((state) => state.swings);
  const hits = usePlayStore((state) => state.hits);
  const shown = pickShownFrame(props.run, watched);

  // the device draws no fight of a catch-up, which can go on for minutes
  const doing = usePlayStore((state) => state.status?.doing.kind ?? null);
  const isCatchingUp = doing === 'catching-up';

  const units = shown
    ? buildFightUnits({
        fighters: shown.frame.fighters,
        avatarName: props.avatarName,
        titles,
        swings,
        hits,
      })
    : null;

  if (!shown || !units?.avatar) {
    return (
      <>
        {isCatchingUp && (
          <MissionHeader
            name="World Map Encounter"
            onEndRun={props.onEndRun}
            progress="Catching up"
          />
        )}
        <EngagementView fight={null} />
      </>
    );
  }

  // between two fights no stage is open, so the device says that it's idle
  const isNextStarting =
    doing === 'fight-starts' ||
    (shown.end !== 'running' && (doing === 'playing' || doing === 'idle'));

  return (
    <>
      <EngagementView
        fight={{
          name: 'World Map Encounter',
          progress: formatProgress(shown, isNextStarting),
          xp: shown.frame.total.xp,
          elapsed: shown.frame.atMs,
          avatar: units.avatar,
          enemies: units.enemies,
        }}
        lastFight={props.lastFight}
        onEndRun={props.onEndRun}
      />
      {content && <Text>Content {content.contentVersion}</Text>}
    </>
  );
}
