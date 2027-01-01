import type { Link } from '@vers/caller';
import { ignoreRejection } from '@zgeoff/std';
import { z } from 'zod';
import { pagePlayer } from './page-player';
import { PortRefusalError } from './ports/port-refusal-error';
import { serveHealth } from './ports/serve-health';
import { servePortCalls } from './ports/serve-port-calls';
import type { AccountMessage, PagePlayer } from './types';

const reply = z.promise(z.unknown());
const bareCall = z.function({ input: [pagePlayer], output: reply });
const inputCall = z.function({ input: [pagePlayer, z.unknown()], output: reply });
const bareCalls = z.object({ createSignInNumber: bareCall, listAvatars: bareCall });

const inputCalls = z.object({
  deleteAvatar: inputCall,
  takeDevice: inputCall,
  createAvatar: inputCall,
  readRulesFile: inputCall,
  readContent: inputCall,
  readRewards: inputCall,
  readGoods: inputCall,
  prepareGear: inputCall,
  returnGear: inputCall,
  readRecords: inputCall,
  revealNodes: inputCall,
  openAvatar: inputCall,
  deliver: inputCall,
});

const read = z.function({ input: [], output: reply });
const one = z.function({ input: [z.unknown()], output: reply });
const ledger = z.object({ submit: one, readHold: one, listHolds: one, readItems: one });
const avatarLedger = z.object({ readAccount: read, listGear: one });
const openLedger = z.function({ input: [z.string()], output: ledger });
const openAvatarLedger = z.function({ input: [z.string()], output: avatarLedger });
const readCompletion = z.function({ input: [z.string(), z.string(), z.string()], output: reply });
const readReports = z.function({ input: [z.number(), z.number()], output: reply });
const readAccountID = z.function({ input: [z.string()], output: reply });
const players = z.object({ ...bareCalls.shape, ...inputCalls.shape });

const services = z.object({
  openLedger,
  openAvatarLedger,
  readCompletion,
  readReports,
  readAccountID,
});

const gameCalls = z.object({ players, services });

interface GameLinkParts {
  readonly pagePort: MessagePort;
  readonly accountID: string;
  readonly release: string;
}

export function createGameLink(parts: GameLinkParts): Link<unknown> {
  const player: PagePlayer = { accountID: parts.accountID, sessionID: null };

  return {
    open: (given) => {
      const calls = gameCalls.parse(given);

      const page = servePortCalls(parts.pagePort, (name, args) =>
        callPlayer(calls.players, player, name, args[0]),
      );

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
        port.postMessage({ kind: 'account', accountID: player.accountID } satisfies AccountMessage);
      };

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

const bareName = bareCalls.keyof();
const inputName = inputCalls.keyof();

type PlayerCalls = z.output<typeof players>;

function callPlayer(calls: PlayerCalls, player: PagePlayer, name: string, input: unknown) {
  const bare = bareName.safeParse(name);

  if (bare.success) {
    return calls[bare.data](player);
  }

  const call = inputName.safeParse(name);

  if (!call.success) {
    throw new PortRefusalError('not-found');
  }

  return calls[call.data](player, input);
}

const serviceCall = z.union([
  z.tuple([z.literal('openLedger'), z.string(), ledger.keyof(), z.unknown()]),
  z.tuple([z.literal('openAvatarLedger'), z.string(), z.literal('readAccount')]),
  z.tuple([z.literal('openAvatarLedger'), z.string(), z.literal('listGear'), z.unknown()]),
  z.tuple([z.literal('readCompletion'), z.string(), z.string(), z.string()]),
  z.tuple([z.literal('readReports'), z.number(), z.number()]),
  z.tuple([z.literal('readAccountID'), z.string()]),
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

  return call[0] === 'readReports'
    ? calls.readReports(call[1], call[2])
    : calls.readAccountID(call[1]);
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
