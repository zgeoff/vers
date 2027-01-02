import { z } from 'zod';

const data = z.object({ kind: z.string() });
const error = z.object({ code: z.string(), message: z.string() });

const readSteps = z.union([
  z.object({ ok: z.literal(true), data }),
  z.object({ ok: z.literal(false), error }),
]);

interface Asked {
  readonly world: string;
  readonly isRestart: boolean;
}

// Says why `up` can't start the asked world, from what the running target answered to `read-steps`,
// or gives null when it can.
export function pickWorldRefusal(asked: Asked, answer: unknown) {
  const read = readSteps.parse(answer);

  if (!read.ok) {
    if (read.error.code === 'not-running') {
      return null;
    }

    return read.error.code === 'target-not-allowed'
      ? 'Only the simulator takes --world. Run `bun verify use --target simulator` first.'
      : isRestartable(asked, read.error.message);
  }

  return asked.isRestart || read.data.kind === asked.world
    ? null
    : `The simulator runs an ${read.data.kind} world. To end it, run \`up --restart --world ${asked.world}\`.`;
}

// a run that can't answer can still be replaced
function isRestartable(asked: Asked, message: string) {
  return asked.isRestart ? null : message;
}
