import type { TCPSocketListener } from 'bun';

// The kernel picks a free port for a listener on port 0; the port stays free once it closes, so a
// child that binds it next gets it, unless another process takes it first.
export function readFreePort(): number {
  const [port] = readFreePorts(1);

  if (port === undefined) {
    throw new Error('readFreePort opened no listener');
  }

  return port;
}

// Each listener stays open until every port is picked: a closed port is free again, and the kernel
// can hand it to the next listener, which gave two children of one stack the same port. A port in
// `taken` belongs to a process that binds it later, such as the run's Chromium, so it is skipped.
export function readFreePorts(
  count: number,
  taken: ReadonlySet<number> = new Set(),
): Array<number> {
  const listeners: Array<TCPSocketListener> = [];

  try {
    const ports: Array<number> = [];

    while (ports.length < count) {
      const listener = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data: () => {} } });

      listeners.push(listener);

      if (!taken.has(listener.port)) {
        ports.push(listener.port);
      }
    }

    return ports;
  } finally {
    for (const listener of listeners) {
      listener.stop(true);
    }
  }
}
