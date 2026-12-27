import { css } from '@vers/styled-system/css';

const header = css({
  alignItems: 'center',
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: '[13px]',
  borderWidth: '[1px]',
  columnGap: '4',
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  paddingX: '4',
  paddingY: '3',
});

const readout = css({
  alignItems: 'baseline',
  columnGap: '4',
  display: 'flex',
  flexWrap: 'wrap',
});

const title = css({
  color: 'text.heading',
  fontFamily: 'display',
  fontSize: 'sm',
  fontWeight: 'semibold',
  letterSpacing: '[0.06em]',
});

const progress = css({
  color: 'text.muted',
  fontFamily: 'mono',
  fontSize: '2xs',
  letterSpacing: '[0.04em]',
});

const reward = css({
  color: 'accent.self',
  fontFamily: 'mono',
  fontSize: '2xs',
  fontWeight: 'bold',
});

const endRun = css({
  backgroundColor: '[transparent]',
  borderColor: 'border.danger',
  borderRadius: '[8px]',
  borderWidth: '[1px]',
  color: 'text.danger',
  cursor: '[pointer]',
  fontFamily: 'display',
  fontSize: '2xs',
  fontWeight: 'semibold',
  letterSpacing: '[0.1em]',
  paddingX: '3',
  paddingY: '2',
});

interface MissionHeaderProps {
  readonly name: string;
  readonly progress: string;
  readonly xp?: number;
  readonly onEndRun?: () => void;
}

export function MissionHeader(props: Readonly<MissionHeaderProps>) {
  return (
    <div className={header}>
      <div className={readout}>
        <span className={title}>{props.name}</span>
        <span className={progress}>{props.progress}</span>
        {props.xp === undefined ? null : <span className={reward}>+{props.xp} XP</span>}
      </div>
      {props.onEndRun === undefined ? null : (
        <button className={endRun} onClick={props.onEndRun} type="button">
          END RUN
        </button>
      )}
    </div>
  );
}
