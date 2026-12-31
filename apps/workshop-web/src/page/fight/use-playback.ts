import type { ExplainAnswer } from '@vers/workshop-contract';
import { useEffect, useState } from 'react';
import type { Spot } from './types';

// Moves a fight's clock with the screen's frames, and holds it at the fight's end.
export function usePlayback(fight: Pick<ExplainAnswer, 'moments' | 'seconds'>) {
  const seconds = fight.seconds;
  const [atSeconds, setAtSeconds] = useState(0);

  // set while a step holds the fight between two moments that share a time
  const [stepCount, setStepCount] = useState<number | null>(null);
  const [isStarted, setIsStarted] = useState(true);
  const [speed, setSpeed] = useState(1);
  const isPlaying = isStarted && atSeconds < seconds;

  useEffect(() => {
    let last: number | null = null;
    let frame = 0;

    const advance = (nowMs: number) => {
      const passed = last === null ? 0 : ((nowMs - last) / 1000) * speed;

      last = nowMs;

      setAtSeconds((at) => Math.min(at + passed, seconds));

      frame = requestAnimationFrame(advance);
    };

    if (isPlaying) {
      frame = requestAnimationFrame(advance);
    }

    return () => {
      cancelAnimationFrame(frame);
    };
  }, [isPlaying, seconds, speed]);

  const passed = fight.moments.filter((moment) => moment.atSeconds <= atSeconds).length;
  const spot: Spot = { atSeconds, count: stepCount ?? passed };

  return {
    spot,
    isPlaying,
    speed,
    setSpeed,
    seek: (toSeconds: number) => {
      setIsStarted(false);
      setAtSeconds(toSeconds);
      setStepCount(null);
    },
    step: (to: Spot) => {
      setIsStarted(false);
      setAtSeconds(to.atSeconds);
      setStepCount(to.count);
    },
    toggle: () => {
      if (atSeconds >= seconds) {
        setAtSeconds(0);
      }

      setStepCount(null);
      setIsStarted(!isPlaying);
    },
  };
}
