import type { Link } from '@vers/caller';
import { ignoreRejection } from '@zgeoff/std';
import { z } from 'zod';
import { pagePlayer } from './page-player';
import { PortRefusalError } from './ports/port-refusal-error';
import { serveHealth } from './ports/serve-health';
import { servePortCalls } from './ports/serve-port-calls';
import type { AccountMessage, PagePlayer, SaveCalls } from './types';

const reply = z.promise(z.unknown());
const playerInput = z.tuple([pagePlayer]).rest(z.unknown());
const playerCall = z.function({ input: playerInput, output: reply });
const read = z.function({ input: [], output: reply });
const one = z.function({ input: [z.unknown()], output: reply });
const ledger = z.object({ submit: one, readHold: one, listHolds: one, readItems: one });
const avatarLedger = z.object({ readAccount: read, listGear: one });
const openLedger = z.function({ input: [z.string()], output: ledger });
const openAvatarLedger = z.function({ input: [z.string()], output: avatarLedger });
const readCompletion = z.function({ input: [z.string(), z.string(), z.string()], output: reply });
const readReports = z.function({ input: [z.number(), z.number()], output: reply });
const readAccountID = z.function({ input: [z.string()], output: reply });
const readAvatarID = z.function({ input: [z.string()], output: reply });

const services = z.object({
  openLedger,
  openAvatarLedger,
  readCompletion,
  readItemContent: read,
  readReports,
  readAccountID,
  readAvatarID,
});

type Sent = 'input' | 'nothing';

interface GameLinkParts {
  readonly pagePort: MessagePort;
  readonly accountID: string;
  readonly release: string;

  // the calls that the page may make, with what each one sends
  readonly playerCalls: Readonly<Record<string, Sent>>;

  // what the device asks about the save itself, each with one value
  readonly saveCalls?: SaveCalls;
}

export function createGameLink(parts: GameLinkParts): Link<unknown> {
  const saves = new Map(Object.entries(parts.saveCalls ?? {}));

  const player: PagePlayer = { accountID: parts.accountID, sessionID: null };
  const account: AccountMessage = { kind: 'account', accountID: parts.accountID };

  const sends = new Map(Object.entries(parts.playerCalls));

  const names = [...sends.keys()];
  const players = z.object(Object.fromEntries(names.map((name) => [name, playerCall])));
  const gameCalls = z.object({ players, services });

  return {
    open: (given) => {
      const calls = gameCalls.parse(given);

      const page = servePortCalls(parts.pagePort, (name, args) => {
        const saveCall = saves.get(name);

        if (saveCall) {
          return saveCall(args[0]);
        }

        const sent = sends.get(name);
        const call = calls.players[name];

        if (!sent || !call) {
          throw new PortRefusalError('not-found');
        }

        return sent === 'input' ? call(player, args[0]) : call(player);
      });

      const serving = new Set([page]);

      let features: typeof page | undefined;
      let stopping = false;

      const retire = async (served: typeof page) => {
        await served.stop();

        serving.delete(served);
      };

      const serveFeatures = (port: MessagePort) => {
        if (stopping) {
          port.close();

          return;
        }

        if (features) {
          ignoreRejection(retire(features), 'the port answers each failed call itself');
        }

        features = servePortCalls(port, (name, args) =>
          callService(calls.services, [name, ...args]),
        );

        serving.add(features);
        port.postMessage(account);
      };

      parts.pagePort.postMessage(account);

      parts.pagePort.addEventListener('message', (event: MessageEvent<{ kind: string }>) => {
        if (event.data.kind === 'features-port') {
          event.ports.forEach(serveFeatures);
        }
      });

      serveHealth(parts.pagePort, 'game', parts.release);

      return Promise.resolve({
        stop: async () => {
          stopping = true;

          await Promise.all([...serving].map((served) => served.stop()));
        },
      });
    },
  };
}

const serviceCall = z.union([
  z.tuple([z.literal('openLedger'), z.string(), ledger.keyof(), z.unknown()]),
  z.tuple([z.literal('openAvatarLedger'), z.string(), z.literal('readAccount')]),
  z.tuple([z.literal('openAvatarLedger'), z.string(), z.literal('listGear'), z.unknown()]),
  z.tuple([z.literal('readCompletion'), z.string(), z.string(), z.string()]),
  z.tuple([z.literal('readItemContent')]),
  z.tuple([z.literal('readReports'), z.number(), z.number()]),
  z.tuple([z.literal('readAccountID'), z.string()]),
  z.tuple([z.literal('readAvatarID'), z.string()]),
]);

type ServiceCalls = z.output<typeof services>;

function callService(calls: ServiceCalls, sent: ReadonlyArray<unknown>) {
  const parsed = serviceCall.safeParse(sent);

  if (!parsed.success) {
    throw new PortRefusalError('refused');
  }

  const call = parsed.data;

  if (call[0] === 'openLedger') {
    return openFeatureLedger(calls, call[1])[call[2]](call[3]);
  }

  if (call[0] === 'openAvatarLedger') {
    const goods = calls.openAvatarLedger(call[1]);

    return call[2] === 'readAccount' ? goods.readAccount() : goods.listGear(call[3]);
  }

  if (call[0] === 'readCompletion') {
    return calls.readCompletion(call[1], call[2], call[3]);
  }

  if (call[0] === 'readItemContent') {
    return calls.readItemContent();
  }

  if (call[0] === 'readReports') {
    return calls.readReports(call[1], call[2]);
  }

  return call[0] === 'readAvatarID' ? calls.readAvatarID(call[1]) : calls.readAccountID(call[1]);
}

function openFeatureLedger(calls: ServiceCalls, feature: string) {
  try {
    return calls.openLedger(feature);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new PortRefusalError('refused');
    }

    throw error;
  }
}
