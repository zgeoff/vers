import { Heading, Text } from '@vers/design-system';
import { match } from 'ts-pattern';
import { LifeReadout } from '../../shared/life-readout';
import { MissionHeader } from '../../shared/mission-header';

export interface FightFrame {
  readonly atMs: number;
  readonly encounter:
    | { readonly kind: 'arrivals'; readonly endsAtMs: number }
    | { readonly kind: 'waves'; readonly group: number; readonly groups: number };
  readonly end: string;
  readonly fighters: ReadonlyArray<{ id: string; lifeMilli: number; maxLifeMilli: number }>;
}

export function FightView(props: Readonly<{ frame: FightFrame }>) {
  const frame = props.frame;

  return (
    <section className="preview-fight">
      <EncounterProgress frame={frame} />
      {frame.fighters.map((fighter, index) => (
        <LifeReadout
          key={fighter.id}
          name={index === 0 ? 'You' : `Wolf ${index}`}
          life={fighter.lifeMilli / 1000}
          maxLife={fighter.maxLifeMilli / 1000}
          tint={index === 0 ? 'self' : 'world'}
        />
      ))}
      <Text>{(frame.atMs / 1000).toFixed(3)} s</Text>
      {frame.end === 'running' ? null : (
        <Heading level={2}>{frame.end === 'defeated' ? 'Defeat' : 'Victory'}</Heading>
      )}
    </section>
  );
}

function EncounterProgress(props: Readonly<{ frame: FightFrame }>) {
  const frame = props.frame;

  return match(frame.encounter)
    .with({ kind: 'waves' }, (encounter) => (
      <>
        <MissionHeader
          name="Woods"
          progress={`Wave ${encounter.group + 1} of ${encounter.groups}`}
        />
        <div className="preview-progress" aria-hidden="true">
          {Array.from({ length: encounter.groups }, (_, index) => (
            <span data-reached={index <= encounter.group} key={index} />
          ))}
        </div>
      </>
    ))
    .with({ kind: 'arrivals' }, (encounter) => (
      <MissionHeader
        name="Woods"
        progress={`${Math.max(0, Math.ceil((encounter.endsAtMs - frame.atMs) / 1000))} s left`}
      />
    ))
    .exhaustive();
}
