import { Text } from '@vers/design-system';
import { useContent } from '../../device/reads/use-content';
import { usePlayStore } from '../../device/state/use-play-store';
import type { CurrentRun } from '../../device/types';
import { EngagementView, MissionHeader } from '../../fight';
import { buildFightUnits } from './build-fight-units';
import { formatProgress } from './format-progress';
import { pickShownFrame } from './pick-shown-frame';

interface LiveEngagementProps {
  readonly avatarName: string;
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

  // the last frame of a fight stays up until the next one of the repeat begins
  const isNextStarting =
    doing === 'fight-starts' || (shown.end !== 'running' && doing === 'playing');

  return (
    <>
      <EngagementView
        fight={{
          name: 'World Map Encounter',
          progress: isNextStarting ? 'The next fight is about to start' : formatProgress(shown),
          xp: shown.frame.total.xp,
          elapsed: shown.frame.atMs,
          avatar: units.avatar,
          enemies: units.enemies,
        }}
        onEndRun={props.onEndRun}
      />
      {content && <Text>Content {content.contentVersion}</Text>}
    </>
  );
}
