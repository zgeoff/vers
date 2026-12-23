import { uniformInt } from 'pure-rand/distribution/uniformInt';
import { xoroshiro128plus } from 'pure-rand/generator/xoroshiro128plus';
import type { DeviceName, Step } from '../types';

type Draw = (min: number, max: number) => number;

const MIN_STEPS = 8;
const MAX_STEPS = 30;

export function buildChaosSteps(seed: number): ReadonlyArray<Step> {
  const generator = xoroshiro128plus(seed);
  const draw: Draw = (min, max) => uniformInt(generator, min, max);

  return Array.from({ length: draw(MIN_STEPS, MAX_STEPS) }, () => buildStep(draw));
}

interface WeightedStep {
  readonly build: (draw: Draw) => Step;
  readonly weight: number;
}

const WEIGHTED_STEPS: ReadonlyArray<WeightedStep> = [
  { build: (draw) => ({ durationMs: draw(1, 40) * 3000, kind: 'pass-time' }), weight: 30 },
  {
    build: (draw) => ({ device: pickDevice(draw), kind: 'start-fight', place: draw(0, 3) }),
    weight: 14,
  },
  { build: (draw) => ({ device: pickDevice(draw), kind: 'stop-fight' }), weight: 9 },
  { build: (draw) => ({ device: pickDevice(draw), kind: 'drop-connection' }), weight: 8 },
  { build: (draw) => ({ device: pickDevice(draw), kind: 'restore-connection' }), weight: 9 },
  { build: (draw) => ({ device: pickDevice(draw), kind: 'lose-reply' }), weight: 8 },
  { build: (draw) => ({ device: pickDevice(draw), kind: 'close-tab' }), weight: 4 },
  {
    build: (draw) => ({ device: pickDevice(draw), kind: 'crash-tab', saves: draw(1, 8) }),
    weight: 5,
  },
  { build: (draw) => ({ device: pickDevice(draw), kind: 'open-tab' }), weight: 8 },
  { build: (draw) => ({ device: pickDevice(draw), kind: 'sign-in' }), weight: 3 },
  { build: (draw) => ({ device: pickDevice(draw), kind: 'sign-out' }), weight: 1 },
  {
    build: (draw) => ({
      device: pickDevice(draw),
      isOn: draw(0, 3) > 0,
      kind: 'choose-auto-retry',
    }),
    weight: 3,
  },
  { build: () => ({ kind: 'settle' }), weight: 7 },
  { build: () => ({ kind: 'settle-one' }), weight: 7 },
];

const TOTAL_WEIGHT = WEIGHTED_STEPS.reduce((total, entry) => total + entry.weight, 0);

function buildStep(draw: Draw): Step {
  let position = draw(1, TOTAL_WEIGHT);

  for (const entry of WEIGHTED_STEPS) {
    position -= entry.weight;

    if (position <= 0) {
      return entry.build(draw);
    }
  }

  return { kind: 'settle' };
}

// most play happens on one device, so the runs that need a single long history get one
function pickDevice(draw: Draw): DeviceName {
  return draw(0, 4) === 0 ? 'phone' : 'laptop';
}
