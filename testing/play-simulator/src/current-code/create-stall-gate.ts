import type { KyselyPlugin } from 'kysely';
import invariant from 'tiny-invariant';

export interface StallGate {
  // the work that runs next gets this many answers from the database, and stops at the last one
  readonly arm: (steps: number, onStall: () => void) => void;

  // the work that runs next loses its database at this step
  readonly armFailure: (steps: number) => void;

  // answers how many of those steps were never reached
  readonly disarm: () => number;
  readonly isStalled: () => boolean;
  readonly plugin: KyselyPlugin;
  readonly release: () => void;
}

export function createStallGate(): StallGate {
  let armed: null | { readonly onStall: (() => void) | null; steps: number } = null;
  let held: null | PromiseWithResolvers<void> = null;

  return {
    arm: (steps, onStall) => {
      invariant(held === null, 'the gate holds one piece of work at a time');

      armed = { onStall, steps };
    },
    armFailure: (steps) => {
      invariant(held === null, 'the gate holds one piece of work at a time');

      armed = { onStall: null, steps };
    },
    disarm: () => {
      const unused = armed?.steps ?? 0;

      armed = null;

      return unused;
    },
    isStalled: () => held !== null,
    plugin: {
      transformQuery: (args) => args.node,
      transformResult: async (args) => {
        if (armed === null) {
          return args.result;
        }

        armed.steps -= 1;

        if (armed.steps > 0) {
          return args.result;
        }

        const onStall = armed.onStall;
        const hold = Promise.withResolvers<void>();

        armed = null;

        if (onStall === null) {
          throw new Error('the connection to the database closed');
        }

        held = hold;

        onStall();

        await hold.promise;

        return args.result;
      },
    },
    release: () => {
      held?.resolve();
      held = null;
    },
  };
}
