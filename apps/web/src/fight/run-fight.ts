import type { FightFrame, ReleasedRules } from './types';

export function runFight(stage: ReturnType<ReleasedRules['createStage']>) {
  const start = performance.now();
  let nextMs = 0;
  let previous: FightFrame | undefined;

  const draw = () => {
    const untilMs = Math.floor(performance.now() - start);

    while (nextMs <= untilMs) {
      stage.advance(nextMs);

      const snapshot = stage.readSnapshot();
      const outcome = stage.readOutcome();
      const [avatar] = snapshot.fighters;

      if (!avatar) {
        throw new Error('Missing avatar');
      }

      const frame: FightFrame = {
        atMs: snapshot.atMs,
        wave: snapshot.wave + 1,
        waves: snapshot.waves,
        life: avatar.lifeMilli / 1000,
        fighters: snapshot.fighters,
        end: outcome.end,
        cause: outcome.cause,
      };

      if (
        frame.life !== previous?.life ||
        frame.wave !== previous.wave ||
        frame.end !== 'running' ||
        nextMs % 50 === 0
      ) {
        globalThis.postMessage(frame);

        previous = frame;
      }

      if (frame.end !== 'running') {
        return;
      }

      nextMs++;
    }

    setTimeout(draw, 32);
  };

  draw();
}
