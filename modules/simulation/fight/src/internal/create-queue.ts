import invariant from 'tiny-invariant';
import type { Booking } from './types';

export function createQueue() {
  const heap: Array<Booking> = [];
  let order = 0;

  const book = (atUs: number, priority: number, act: () => void) => {
    const entry = { atUs, priority, act, order: order++ };
    let index = heap.length;

    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      const current = heap[parent];

      invariant(current);

      if (isEarlier(current, entry)) {
        break;
      }

      heap[index] = current;
      index = parent;
    }

    heap[index] = entry;

    return entry;
  };

  const take = () => {
    const [first] = heap;
    const last = heap.pop();

    invariant(first && last);

    if (heap.length > 0) {
      let index = 0;

      while (index * 2 + 1 < heap.length) {
        const left = index * 2 + 1;
        const right = heap[left + 1];
        const child = heap[left];

        invariant(child);

        const smaller = right && isEarlier(right, child) ? right : child;

        if (isEarlier(last, smaller)) {
          break;
        }

        heap[index] = smaller;
        index = smaller === child ? left : left + 1;
      }

      heap[index] = last;
    }

    return first;
  };

  return { book, take, nextAtUs: () => heap[0]?.atUs };
}

function isEarlier(left: Booking, right: Booking) {
  return (
    left.atUs < right.atUs ||
    (left.atUs === right.atUs &&
      (left.priority < right.priority ||
        (left.priority === right.priority && left.order < right.order)))
  );
}
