import { Button } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ExplainAnswer } from '@vers/workshop-contract';
import { Select } from '../common/select';
import { FighterBar } from './fighter-bar';
import { formatEnd } from './format-end';
import { MomentsList } from './moments-list';
import { pickStepTime } from './pick-step-time';
import { readFightAt } from './read-fight-at';
import { usePlayback } from './use-playback';

const stage = css({
  display: 'grid',
  gap: '6',
  gridTemplateColumns: { base: '1', md: '[1fr 2fr]' },
});

const enemies = css({
  alignContent: 'start',
  display: 'grid',
  gap: '3',
  gridTemplateColumns: '[repeat(auto-fill, minmax(140px, 1fr))]',
});

const controls = css({ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: '3' });

const clock = css({
  color: 'text.heading',
  fontFamily: 'mono',
  fontSize: 'sm',
  fontVariantNumeric: 'tabular-nums',
  minWidth: '32',
});

const speeds = [0.5, 1, 2, 4];

interface Props {
  readonly answer: ExplainAnswer;
}

export function FightStage(props: Props) {
  const answer = props.answer;
  const playback = usePlayback(answer.seconds);
  const at = readFightAt(answer, playback.atSeconds);
  const times = [0, ...answer.moments.map((moment) => moment.atSeconds), answer.seconds];
  const back = pickStepTime(times, playback.atSeconds, 'back');
  const forward = pickStepTime(times, playback.atSeconds, 'forward');

  return (
    <div className={css({ display: 'flex', flexDirection: 'column', gap: '5' })}>
      <div className={controls}>
        <Button
          onClick={() => {
            playback.toggle();
          }}
          size="sm"
          type="button"
        >
          {playback.isPlaying ? 'Pause' : 'Play'}
        </Button>
        <Button
          aria-label="Step back a moment"
          disabled={back === null}
          onClick={() => {
            playback.jump(back ?? 0);
          }}
          size="sm"
          type="button"
        >
          ‹
        </Button>
        <Button
          aria-label="Step to the next moment"
          disabled={forward === null}
          onClick={() => {
            playback.jump(forward ?? answer.seconds);
          }}
          size="sm"
          type="button"
        >
          ›
        </Button>
        <input
          aria-label="Time in the fight"
          className={css({ accentColor: 'accent.self', flexGrow: '1', minWidth: '32' })}
          max={answer.seconds}
          min={0}
          onChange={(event) => {
            playback.jump(Number(event.currentTarget.value));
          }}
          step="any"
          type="range"
          value={playback.atSeconds}
        />
        <span className={clock}>
          {playback.atSeconds.toFixed(2)} / {answer.seconds.toFixed(2)} s
        </span>
        <Select
          label="Speed"
          onChange={(speed) => {
            playback.setSpeed(Number(speed));
          }}
          options={speeds.map((speed) => ({ value: String(speed), label: `${speed}×` }))}
          value={String(playback.speed)}
        />
      </div>
      <div className={stage}>
        <FighterBar fighter={at.avatar} tint="self" />
        <section aria-label={`Group ${at.group + 1}`} className={enemies}>
          {at.enemies.map((enemy) => (
            <FighterBar key={enemy.id} fighter={enemy} tint="unique" />
          ))}
        </section>
      </div>
      <output className={css({ color: 'text.heading', fontSize: 'sm', minHeight: '5' })}>
        {playback.atSeconds >= answer.seconds && formatEnd(answer)}
      </output>
      <MomentsList count={at.count} moments={answer.moments} />
    </div>
  );
}
