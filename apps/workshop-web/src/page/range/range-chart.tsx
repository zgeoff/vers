import { css } from '@vers/styled-system/css';
import type { SweepAnswer } from '@vers/workshop-contract';
import { useState } from 'react';
import { formatAmount } from '../figures/format-amount';
import type { Figure } from '../figures/types';
import { buildChart } from './build-chart';
import type { PlacedPoint } from './build-chart';

const SIZE = { width: 300, height: 120 };
const EDGE = { left: 52, right: 12, top: 10, bottom: 22 };
const card = css({ display: 'flex', flexDirection: 'column', gap: '1', minWidth: '0' });
const title = css({ color: 'text.heading', fontSize: 'sm', fontWeight: 'semibold' });
const readout = css({ color: 'text.muted', fontSize: 'xs', minHeight: '5' });
const amount = css({ color: 'text.heading', fontWeight: 'semibold' });
const axis = css({ fill: 'text.muted', fontSize: '[10px]' });
const grid = css({ stroke: 'border.strong' });
const now = css({ stroke: 'text.muted' });
const band = css({ fill: 'accent.damage.cold', fillOpacity: '[0.14]' });
const line = css({ fill: '[none]', stroke: 'accent.damage.cold' });
const dot = css({ fill: 'accent.damage.cold', stroke: 'bg.panel' });

interface Props {
  readonly figure: Figure;
  readonly points: SweepAnswer['points'];

  // the number's value in the draft, marked when it is inside the range
  readonly current: number | null;
}

export function RangeChart(props: Props) {
  const [shownValue, setShownValue] = useState<number | null>(null);
  const figure = props.figure;

  const chart = buildChart(
    props.points.map((point) => ({ value: point.value, estimate: point.figures[figure.key] })),
    SIZE,
  );

  const shown = chart.points.find((point) => point.value === shownValue);
  const readPoint = shown ?? chart.points.find((point) => point.value === props.current);
  const ends = [props.points[0]?.value, props.points.at(-1)?.value];

  const isCurrentInside =
    props.current !== null &&
    props.current >= Math.min(...props.points.map((point) => point.value)) &&
    props.current <= Math.max(...props.points.map((point) => point.value));

  return (
    <figure className={card}>
      <figcaption className={title}>{figure.label}</figcaption>
      <div className={readout}>
        {readPoint && (
          <>
            <span className={amount}>{formatAmount(readPoint.amount, figure)}</span> ±{' '}
            {formatAmount(readPoint.margin, figure)} at {readPoint.value.toLocaleString('en')}
          </>
        )}
      </div>
      <svg
        aria-label={`${figure.label} over the range. The table below holds each value.`}
        onPointerLeave={() => {
          setShownValue(null);
        }}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const width = SIZE.width + EDGE.left + EDGE.right;
          const x = ((event.clientX - box.left) / box.width) * width - EDGE.left;

          setShownValue(pickNearest(chart.points, x)?.value ?? null);
        }}
        role="img"
        viewBox={`${-EDGE.left} ${-EDGE.top} ${SIZE.width + EDGE.left + EDGE.right} ${SIZE.height + EDGE.top + EDGE.bottom}`}
      >
        {chart.ticks.map((tick) => (
          <g key={tick.amount}>
            <line className={grid} x1={0} x2={SIZE.width} y1={tick.y} y2={tick.y} />
            <text className={axis} textAnchor="end" x={-6} y={tick.y + 3}>
              {tick.amount.toLocaleString('en', { maximumFractionDigits: 2 })}
              {figure.unit}
            </text>
          </g>
        ))}
        {ends.map((value, index) => (
          <text
            key={index === 0 ? 'from' : 'to'}
            className={axis}
            textAnchor={index === 0 ? 'start' : 'end'}
            x={index === 0 ? 0 : SIZE.width}
            y={SIZE.height + 15}
          >
            {value?.toLocaleString('en')}
          </text>
        ))}
        {isCurrentInside && (
          <line
            className={now}
            strokeDasharray="6 4"
            strokeWidth={1.5}
            x1={chart.toX(props.current)}
            x2={chart.toX(props.current)}
            y1={0}
            y2={SIZE.height}
          />
        )}
        {chart.runs.map((run) => (
          <g key={run[0]?.value}>
            <path className={band} d={buildBand(run)} />
            <path
              className={line}
              d={buildLine(run)}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
            />
          </g>
        ))}
        {shown && <line className={now} x1={shown.x} x2={shown.x} y1={0} y2={SIZE.height} />}
        {chart.points.map((point) => (
          <circle
            key={point.value}
            className={dot}
            cx={point.x}
            cy={point.y}
            r={point === shown ? 5 : 4}
            strokeWidth={2}
          />
        ))}
      </svg>
    </figure>
  );
}

function pickNearest(points: ReadonlyArray<PlacedPoint>, x: number) {
  return points.toSorted((left, right) => Math.abs(left.x - x) - Math.abs(right.x - x))[0];
}

function buildBand(run: ReadonlyArray<PlacedPoint>) {
  const above = run.map((point) => `${point.x} ${point.top}`);
  const below = run.toReversed().map((point) => `${point.x} ${point.bottom}`);

  return `M${[...above, ...below].join('L')}Z`;
}

function buildLine(run: ReadonlyArray<PlacedPoint>) {
  return `M${run.map((point) => `${point.x} ${point.y}`).join('L')}`;
}
