import type { WorkerState, WorkerStates } from './types';

interface OpenedWorker {
  readonly addEventListener: (type: 'error', listener: (event: Event) => void) => void;
  readonly postMessage: (message: unknown, ports: Array<MessagePort>) => void;
  readonly terminate: () => void;
}

type Service = keyof WorkerStates;

type OpenWorker = (service: Service) => OpenedWorker;

const healthDelayMs = 10_000;

export function startWorkers(
  openWorker: OpenWorker,
  onChange: (states: WorkerStates) => void,

  // the page's port to each worker, and again to one that took a silent one's place
  onPort: (service: Service, port: MessagePort) => void = () => {},
): Promise<void> {
  const ready = Promise.withResolvers<void>();
  const waiting = { game: true, features: true };
  const starting: WorkerState = { kind: 'starting', why: null };
  let states: WorkerStates = { game: starting, features: starting };
  let timer: ReturnType<typeof setTimeout> | undefined;

  const report = (service: Service, state: WorkerState) => {
    const before = states[service];

    if (before.kind !== state.kind || before.why !== state.why) {
      states = { ...states, [service]: state };

      onChange(states);
    }
  };

  const recordHealth = (service: Service) => {
    if (!waiting[service]) {
      return;
    }

    waiting[service] = false;

    report(service, { kind: 'ready', why: null });

    if (service === 'game') {
      ready.resolve();
    }

    if (!waiting.game) {
      clearTimeout(timer);

      const next = waiting.features ? replaceFeatures : askBoth;

      timer = setTimeout(next, healthDelayMs);
    }
  };

  const recordError = (service: Service, event: Event) => {
    if (states[service].kind === 'ready') {
      return;
    }

    const why = 'message' in event && typeof event.message === 'string' ? event.message : null;

    report(service, { kind: 'failed', why });

    if (service === 'game') {
      clearTimeout(timer);

      ready.reject(new Error('The game could not start', { cause: why }));
    }
  };

  const connect = (service: Service, peerPorts: ReadonlyArray<MessagePort>) => {
    const worker = openWorker(service);

    const channel = new MessageChannel();

    let ended = false;

    worker.addEventListener('error', (event) => {
      if (!ended) {
        recordError(service, event);
      }
    });

    channel.port1.addEventListener('message', (event: MessageEvent<object>) => {
      if (!ended && 'startedAtMs' in event.data) {
        recordHealth(service);
      }
    });

    channel.port1.start();

    onPort(service, channel.port1);

    worker.postMessage({ kind: 'start' }, [channel.port2, ...peerPorts]);

    const end = () => {
      ended = true;

      worker.terminate();
      channel.port1.close();
    };

    return { port: channel.port1, end };
  };

  const game = connect('game', []);

  const connectFeatures = () => {
    const peers = new MessageChannel();

    try {
      const opened = connect('features', [peers.port2]);

      game.port.postMessage({ kind: 'features-port' }, [peers.port1]);

      return opened;
    } catch (error) {
      report('features', { kind: 'failed', why: error instanceof Error ? error.message : null });

      return null;
    }
  };

  let features = connectFeatures();

  const askBoth = () => {
    waiting.game = true;
    waiting.features = true;

    game.port.postMessage({ kind: 'health' });
    features?.port.postMessage({ kind: 'health' });
    timer = setTimeout(reportSilentGame, healthDelayMs);
  };

  const reportSilentGame = () => {
    // a slow start may still answer, and is then ready
    if (states.game.kind !== 'failed') {
      report('game', { kind: 'silent', why: null });
    }
  };

  const replaceFeatures = () => {
    if (states.features.kind !== 'failed') {
      report('features', { kind: 'silent', why: null });
    }

    features?.end();
    features = connectFeatures();

    askBoth();
  };

  askBoth();

  return ready.promise;
}
