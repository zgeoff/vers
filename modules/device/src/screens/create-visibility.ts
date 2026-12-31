import type { Device, PlayPorts } from '../types';
import { readOwned } from './read-owned';
import type { Page } from './types';

interface VisibilityParts {
  readonly ports: Pick<PlayPorts, 'clock' | 'faults' | 'session' | 'store'>;
  readonly device: Pick<Device, 'writeAbsence' | 'writeReturn'>;
  readonly wakeAll: () => void;
}

const MARK_TRIES = 5;

// The game is visible while any of its pages is. The save marks when the last one hides, and when
// the first one is back, for the summary of the time away.
export function createVisibility(parts: VisibilityParts) {
  const ports = parts.ports;

  const visible = new Set<Page>();
  const hidden = new WeakSet<Page>();

  let marking = Promise.resolve();
  let hasSaid = false;

  // play goes on beside this, so the point that it read may have moved by the write
  const writeMark = async (isVisible: boolean) => {
    for (let tries = 0; tries < MARK_TRIES; tries++) {
      const avatar = await readPlaying(ports);

      if (!avatar) {
        return;
      }

      const point = { ...avatar.identity, lastLinkID: avatar.play.lastLinkID };
      const write = isVisible ? parts.device.writeReturn : parts.device.writeAbsence;

      const answer = await write(point, ports.clock.now());

      if (answer.kind !== 'moved') {
        return;
      }
    }
  };

  const markAfter = async (previous: Promise<void>, isVisible: boolean) => {
    await previous;

    try {
      await writeMark(isVisible);
    } catch (error) {
      ports.faults.recordFault({ kind: 'cannot-save', cause: error });
    }
  };

  const show = (page: Page) => {
    const isFirst = visible.size === 0;

    hasSaid = true;

    visible.add(page);
    hidden.delete(page);

    if (isFirst) {
      marking = markAfter(marking, true);

      parts.wakeAll();
    }
  };

  const hide = (page: Page) => {
    const wasShown = visible.delete(page);

    hidden.add(page);

    if (wasShown && visible.size === 0) {
      marking = markAfter(marking, false);
    }
  };

  // a mark that came before the device could write was lost, such as while another tab played
  const markAgain = () => {
    if (hasSaid) {
      marking = markAfter(marking, visible.size > 0);
    }
  };

  return {
    show,
    hide,
    markAgain,

    // a page that hasn't said yet may be on screen
    isHidden: (page: Page) => hidden.has(page),
    waitForMark: () => marking,
  };
}

async function readPlaying(ports: Pick<PlayPorts, 'session' | 'store'>) {
  const session = await ports.session.readSession();

  if (!session) {
    return null;
  }

  const account = await ports.store.readAccount(session.accountID);

  const avatarID = account?.playingAvatarID ?? null;

  return avatarID === null ? null : readOwned(ports, avatarID);
}
