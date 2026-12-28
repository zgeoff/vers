import { Heading, Text } from '@vers/design-system';
import { LifeReadout } from '../../shared/life-readout';
import { MissionHeader } from '../../shared/mission-header';

export interface FightFrame {
  readonly atMs: number;
  readonly wave: number;
  readonly waves: number;
  readonly end: string;
  readonly fighters: ReadonlyArray<{ id: string; lifeMilli: number; maxLifeMilli: number }>;
}

export function FightView(props: Readonly<{ frame: FightFrame }>) {
  const frame = props.frame;

  return (
    <section className="preview-fight">
      <MissionHeader name="Woods" progress={`Wave ${frame.wave} of ${frame.waves}`} />
      <div className="preview-progress" aria-hidden="true">
        {Array.from({ length: frame.waves }, (_, index) => (
          <span data-reached={index < frame.wave} key={index} />
        ))}
      </div>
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
