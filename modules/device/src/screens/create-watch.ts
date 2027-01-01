import { stringifyCanonical } from '@vers/canonical-json';
import type { ShownItem } from '@vers/device-contract';
import type { FightNews } from '../play/types';
import type { DeviceStatus, ShownStage } from '../types';

// It holds at most one status, one change and a frame of each of two stages, in the order they came,
// so they never pile up here. A frame that a newer one replaces takes its hit numbers with it. Each
// fight that starts or is won counts, so none of those is dropped.
export function createWatch(status: DeviceStatus | null) {
  const state = { isEnded: false };
  let lastRead = '';
  let waiting: ReadonlyArray<ShownItem> = status ? [{ kind: 'status', status }] : [];
  let gate = Promise.withResolvers<void>();

  const setWaiting = (items: ReadonlyArray<ShownItem>) => {
    waiting = items;

    gate.resolve();

    gate = Promise.withResolvers();
  };

  return {
    // the device says what it is doing at every turn, and a page needs only what is new
    publishStatus: (value: DeviceStatus) => {
      const others = waiting.filter((item) => item.kind !== 'status');
      const isNews = formatStatus(value) !== lastRead;

      setWaiting([...others, ...(isNews ? [{ kind: 'status', status: value } as const] : [])]);
    },
    publishFrame: (value: ShownStage) => {
      const others = waiting.filter(
        (item) => item.kind !== 'frame' || item.stageID !== value.stageID,
      );

      const oldest = others.filter((item) => item.kind === 'frame').at(-2);

      setWaiting([...others.filter((item) => item !== oldest), { kind: 'frame', ...value }]);
    },

    // one that waits already makes the page read all that this one is about
    publishChange: () => {
      if (!waiting.some((item) => item.kind === 'changed')) {
        setWaiting([...waiting, { kind: 'changed' }]);
      }
    },
    publishFight: (value: FightNews) => {
      setWaiting([...waiting, value]);
    },
    end: () => {
      state.isEnded = true;

      setWaiting([]);
    },
    read: async function* read(): AsyncGenerator<ShownItem> {
      while (!state.isEnded) {
        const next = gate.promise;
        const [item, ...rest] = waiting;

        if (item) {
          waiting = rest;

          if (item.kind === 'status') {
            lastRead = formatStatus(item.status);
          }

          yield item;
        } else {
          await next;
        }
      }
    },
  };
}

function formatStatus(status: DeviceStatus) {
  return stringifyCanonical({ ...status, doing: { ...status.doing } });
}
