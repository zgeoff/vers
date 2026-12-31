import { createLinePort } from '../create-line-port';
import type { TestLink } from './types';

export function openLineLink(): TestLink {
  const pageEnd = createLinePort((line) => {
    queueMicrotask(() => {
      deviceEnd.receive(line);
    });
  });

  const deviceEnd = createLinePort((line) => {
    queueMicrotask(() => {
      pageEnd.receive(line);
    });
  });

  return {
    pageEnd,
    deviceEnd,
    killPage: deviceEnd.close,
    killDevice: pageEnd.close,
    stop: () => {},
  };
}
