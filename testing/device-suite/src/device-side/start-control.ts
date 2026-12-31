import type { PlayPorts } from '@vers/device';
import { createServers } from '@vers/device-http';
import { statNames } from '@vers/stats/names';
import { createBackgroundWork } from '@zgeoff/std';
import type { Control } from '../types';
import { controlSchema } from './control-schema';

type SuitePorts = Pick<PlayPorts, 'app' | 'clock' | 'faults' | 'session'> &
  ReturnType<typeof createServers>;

interface ControlledSide {
  readonly ports: SuitePorts;
  readonly readControl: () => Control;
}

// The device's side of a test: a clock that a test can move, the real services over HTTP, and a
// report of each fault. It follows what the test sets for as long as the device lives.
export async function startControl(
  origin: string,
  session: PlayPorts['session'],
): Promise<ControlledSide> {
  const timers = new Set<{ readonly atMs: number; readonly fire: () => void }>();

  let control: Control = await readControl(origin, -1);

  const now = () => Date.now() + control.offsetMs;

  const fireDue = () => {
    for (const timer of [...timers].toSorted((left, right) => left.atMs - right.atMs)) {
      if (timer.atMs <= now() && timers.delete(timer)) {
        timer.fire();
      }
    }
  };

  const schedule = (fire: () => void, delayMs: number) => {
    const timer = { atMs: now() + Math.max(0, delayMs), fire };

    timers.add(timer);

    setTimeout(fireDue, Math.max(0, delayMs) + 1);

    return () => {
      timers.delete(timer);
    };
  };

  const clock: SuitePorts['clock'] = {
    now,
    schedule,
    sleep: (delayMs, signal) =>
      new Promise((resolve) => {
        const cancel = schedule(resolve, delayMs);

        signal?.addEventListener('abort', () => {
          cancel();
          resolve();
        });
      }),
  };

  const follow = async () => {
    for (;;) {
      control = await readControl(origin, control.number);

      fireDue();
    }
  };

  // both fail once the test has ended, and the device's side ends then too
  const background = createBackgroundWork({ onError: () => {} });

  background.run('follow the test', follow);

  const servers = createServers({
    origin,
    clock,
    statNames,
    session,
    send: (request) => fetch(request),

    // stands in for the cookie of whoever is signed in
    sendWithSession: async (request) => {
      const signedIn = await session.readSession();

      const headers = new Headers(request.headers);

      headers.set('x-account', signedIn?.accountID ?? '');

      return fetch(new Request(request, { headers }));
    },
  });

  return {
    readControl: () => control,
    ports: {
      ...servers,
      clock,
      session,
      app: { requestUpdate: () => {} },
      faults: {
        recordFault: (fault) => {
          background.run('report a fault', () =>
            fetch(`${origin}/fault`, { method: 'POST', body: fault.kind }),
          );
        },
      },
    },
  };
}

// the ask itself tells the test which device has taken which change
const DEVICE = crypto.randomUUID();

async function readControl(origin: string, seen: number): Promise<Control> {
  const response = await fetch(`${origin}/control?device=${DEVICE}&seen=${seen}`);
  const answer: unknown = await response.json();

  return controlSchema.parse(answer);
}
