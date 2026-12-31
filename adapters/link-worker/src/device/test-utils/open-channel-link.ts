import { openPeerPort } from '../open-peer-port';
import { createMockLocks } from './create-mock-locks';
import type { TestLink } from './types';

export function openChannelLink(): TestLink {
  const channel = new MessageChannel();

  const locks = createMockLocks();
  const page = locks.openClient();
  const worker = locks.openClient();

  return {
    pageEnd: openPeerPort(channel.port1, page),
    deviceEnd: openPeerPort(channel.port2, worker),
    killPage: page.kill,
    killDevice: worker.kill,
    stop: () => {
      channel.port1.close();
      channel.port2.close();
    },
  };
}
