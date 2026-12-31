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

  return {
    addEventListener: events.addEventListener.bind(events),
    postMessage: (message: unknown) => {
      if (isOpen) {
        writeLine(formatLine(message));
      }
    },
    receive: (line) => {
      if (isOpen) {
        events.dispatchEvent(new MessageEvent('message', { data: parseLine(line) }));
      }
    },
    close: () => {
      if (isOpen) {
        isOpen = false;

        events.dispatchEvent(new Event('close'));
      }
    },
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

function parseLine(line: string) {
  const parsed: unknown = JSON.parse(line);

  return Array.isArray(parsed) ? Uint8Array.fromBase64(String(parsed[0])) : parsed;
}
