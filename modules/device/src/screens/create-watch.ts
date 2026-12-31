import { stringifyCanonical } from '@vers/canonical-json';
import type { DeviceStatus, ShownStage } from '../types';
import type { WatchedItem } from './types';

// It holds at most one item of each kind, so a page that reads slowly gets the latest and nothing
// piles up here. A frame that a newer one replaces takes its hit numbers with it.
export function createWatch(status: DeviceStatus) {
  const state = { isEnded: false };
  let lastStatus = formatStatus(status);
  let nextStatus: DeviceStatus | undefined = status;
  let nextFrame: ShownStage | undefined;
  let hasChanged = false;
  let gate = Promise.withResolvers<void>();

  const wake = () => {
    gate.resolve();

    gate = Promise.withResolvers();
  };

  const take = (): WatchedItem | undefined => {
    if (nextStatus) {
      const item = { kind: 'status', status: nextStatus } as const;

      nextStatus = undefined;

      return item;
    }

    // the last frame of a stage comes before the change that ends it
    if (nextFrame) {
      const item = { kind: 'frame', ...nextFrame } as const;

      nextFrame = undefined;

      return item;
    }

    if (hasChanged) {
      hasChanged = false;

      return { kind: 'changed' };
    }

    return undefined;
  };

  return {
    // the device says what it is doing at every turn, and a page needs only what is new
    publishStatus: (value: DeviceStatus) => {
      const text = formatStatus(value);

      if (text !== lastStatus) {
        lastStatus = text;
        nextStatus = value;

        wake();
      }
    },
    publishFrame: (value: ShownStage) => {
      nextFrame = value;

      wake();
    },
    publishChange: () => {
      hasChanged = true;

      wake();
    },
    end: () => {
      state.isEnded = true;

      wake();
    },
    read: async function* read(): AsyncGenerator<WatchedItem> {
      while (!state.isEnded) {
        const waiting = gate.promise;
        const item = take();

        if (item) {
          yield item;
        } else {
          await waiting;
        }
      }
    },
  };
}

function formatStatus(status: DeviceStatus) {
  return stringifyCanonical({ mustSignIn: status.mustSignIn, doing: { ...status.doing } });
}
