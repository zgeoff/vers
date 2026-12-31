import { ConnectionClosedError, createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/message-port';
import type { DeviceClient, DeviceOutputs, ServerCalls } from '@vers/device-contract';
import type { CallArgs, CallName, LinkPort, WatchCall } from './types';

interface NoAnswer {
  readonly kind: 'no-answer';
}

// A call whose device went away answers no-answer, and nothing here sends it again.
export type DeviceLink = {
  readonly [Name in CallName]: (...args: CallArgs<Name>) => Promise<DeviceOutputs[Name] | NoAnswer>;
} & {
  // it ends with the device, and a new one waits for the next device
  readonly watch: WatchCall;
  readonly server: ServerCalls;
};

interface Connection {
  readonly client: DeviceClient;
  isOpen: boolean;
}

const RECONNECT_MS = 250;

// Opens a port to the device, and another whenever the last one closes. openPort answers at once, so
// a device that can't start shows as a port that closes.
export function connectDevice(openPort: () => LinkPort): DeviceLink {
  let connecting = Promise.withResolvers<Connection>();

  const connect = (): Connection => {
    const port = openPort();

    const opened: Connection = {
      client: createORPCClient<DeviceClient>(new RPCLink({ port })),
      isOpen: true,
    };

    port.addEventListener(
      'close',
      () => {
        opened.isOpen = false;
        connecting = Promise.withResolvers();

        setTimeout(() => {
          connection = connect();
        }, RECONNECT_MS);
      },
      { once: true },
    );

    connecting.resolve(opened);

    return opened;
  };

  let connection = connect();

  const call = async <Answer>(
    send: (client: DeviceClient) => Promise<Answer>,
  ): Promise<Answer | NoAnswer> => {
    const used = connection;

    if (!used.isOpen) {
      return { kind: 'no-answer' };
    }

    try {
      return await send(used.client);
    } catch (error) {
      if (!used.isOpen || error instanceof ConnectionClosedError) {
        return { kind: 'no-answer' };
      }

      throw error;
    }
  };

  return {
    watch: async function* watch(input, signal) {
      const used = await connecting.promise;

      const options = signal ? { signal } : {};

      try {
        for await (const item of await used.client.watch(input, options)) {
          // what still waits here is older than what the next device answers
          if (!used.isOpen) {
            return;
          }

          yield item;
        }
      } catch (error) {
        if (used.isOpen && signal?.aborted !== true) {
          throw error;
        }
      }
    },
    listAvatars: () => call((client) => client.listAvatars()),
    readAvatar: (input) => call((client) => client.readAvatar(input)),
    readContent: (input) => call((client) => client.readContent(input)),
    readMap: (input) => call((client) => client.readMap(input)),
    readNotices: () => call((client) => client.readNotices()),
    readUnsent: () => call((client) => client.readUnsent()),
    setVisible: (input) => call((client) => client.setVisible(input)),
    chooseAvatar: (input) => call((client) => client.chooseAvatar(input)),
    startStage: (input) => call((client) => client.startStage(input)),
    leaveStage: (input) => call((client) => client.leaveStage(input)),
    setAfterDefeat: (input) => call((client) => client.setAfterDefeat(input)),
    signIn: () => call((client) => client.signIn()),
    signOut: (input) => call((client) => client.signOut(input)),
    sendAll: () => call((client) => client.sendAll()),
    askForNews: () => call((client) => client.askForNews()),
    acknowledgeCloses: (input) => call((client) => client.acknowledgeCloses(input)),
    dismissNotice: (input) => call((client) => client.dismissNotice(input)),
    server: {
      listAvatars: (input) => call((client) => client.server.listAvatars(input)),
      createAvatar: (input) => call((client) => client.server.createAvatar(input)),
      renameAvatar: (input) => call((client) => client.server.renameAvatar(input)),
      deleteAvatar: (input) => call((client) => client.server.deleteAvatar(input)),
      readRewards: (input) => call((client) => client.server.readRewards(input)),
      readGoods: (input) => call((client) => client.server.readGoods(input)),
      callFeature: (input) => call((client) => client.server.callFeature(input)),
      signYes: (input) => call((client) => client.server.signYes(input)),
    },
  };
}
