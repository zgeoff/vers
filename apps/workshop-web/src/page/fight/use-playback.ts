import { useEffect, useState } from 'react';

// Moves a fight's clock with the screen's frames, and holds it at the fight's end.
export function usePlayback(seconds: number) {
  const [atSeconds, setAtSeconds] = useState(0);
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

  return {
    atSeconds,
    isPlaying,
    speed,
    setSpeed,
    jump: (toSeconds: number) => {
      setIsStarted(false);
      setAtSeconds(toSeconds);
    },
    toggle: () => {
      if (atSeconds >= seconds) {
        setAtSeconds(0);
      }

      setIsStarted(!isPlaying);
    },
  };
}
