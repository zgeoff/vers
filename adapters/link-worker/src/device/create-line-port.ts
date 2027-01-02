import type { LinkPort } from './types';

export interface LinePort extends LinkPort {
  readonly receive: (line: string) => void;
  readonly close: () => void;
}

// A port over lines of text, such as the output of a program. A line holds one message: its text as
// JSON, or its bytes as base64 in a list of one.
export function createLinePort(writeLine: (line: string) => void): LinePort {
  const events = new EventTarget();

  let isOpen = true;

  // what came before anything listened, as a MessagePort keeps it until it starts
  let early: Array<MessageEvent> | null = [];

  const close = () => {
    if (isOpen) {
      isOpen = false;

      events.dispatchEvent(new Event('close'));
    }
  };

  return {
    addEventListener: (...args: Parameters<EventTarget['addEventListener']>) => {
      events.addEventListener(...args);

      if (args[0] === 'message' && early) {
        const kept = early;

        early = null;

        for (const event of kept) {
          events.dispatchEvent(event);
        }
      }
    },
    postMessage: (message: unknown) => {
      if (isOpen) {
        writeLine(formatLine(message));
      }
    },
    receive: (line) => {
      const message = isOpen ? parseLine(line) : null;

      if (message) {
        const event = new MessageEvent('message', message);

        if (early) {
          early.push(event);
        } else {
          events.dispatchEvent(event);
        }
      } else {
        // a call whose line was lost would wait for ever
        close();
      }
    },
    close,
  };
}

function formatLine(message: unknown) {
  if (message instanceof Uint8Array) {
    return JSON.stringify([message.toBase64()]);
  }

  if (typeof message !== 'string') {
    throw new TypeError('A line carries only text or bytes');
  }

  return JSON.stringify(message);
}

// null for a line that is cut short, or that something else wrote
function parseLine(line: string) {
  try {
    const parsed: unknown = JSON.parse(line);

    return { data: Array.isArray(parsed) ? Uint8Array.fromBase64(String(parsed[0])) : parsed };
  } catch {
    return null;
  }
}
