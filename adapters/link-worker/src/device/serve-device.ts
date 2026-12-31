import { implement } from '@orpc/server';
import { RPCHandler } from '@orpc/server/message-port';
import { contract } from '@vers/device-contract';
import type {
  CallArgs,
  CallName,
  DeviceOutputs,
  ServerCalls,
  WatchCall,
} from '@vers/device-contract';
import type { LinkPort } from './types';

type DeviceCalls = {
  readonly [Name in CallName]: (...args: CallArgs<Name>) => Promise<DeviceOutputs[Name]>;
} & { readonly watch: WatchCall };

export interface ServedPage {
  readonly calls: DeviceCalls;
  readonly server: ServerCalls;
  readonly close: () => void;
}

// Answers one page's calls on its port, until the port closes.
export function serveDevice(port: LinkPort, page: ServedPage): void {
  const os = implement(contract);
  const calls = page.calls;
  const server = page.server;

  const router = os.router({
    watch: os.watch.handler((call) => calls.watch(call.input, call.signal)),
    listAvatars: os.listAvatars.handler(() => calls.listAvatars()),
    readAvatar: os.readAvatar.handler((call) => calls.readAvatar(call.input)),
    readContent: os.readContent.handler((call) => calls.readContent(call.input)),
    readMap: os.readMap.handler((call) => calls.readMap(call.input)),
    readNotices: os.readNotices.handler(() => calls.readNotices()),
    readUnsent: os.readUnsent.handler(() => calls.readUnsent()),
    setVisible: os.setVisible.handler((call) => calls.setVisible(call.input)),
    chooseAvatar: os.chooseAvatar.handler((call) => calls.chooseAvatar(call.input)),
    startStage: os.startStage.handler((call) => calls.startStage(call.input)),
    leaveStage: os.leaveStage.handler((call) => calls.leaveStage(call.input)),
    writeChoice: os.writeChoice.handler((call) => calls.writeChoice(call.input)),
    prepareGear: os.prepareGear.handler((call) => calls.prepareGear(call.input)),
    releaseGear: os.releaseGear.handler((call) => calls.releaseGear(call.input)),
    setAfterDefeat: os.setAfterDefeat.handler((call) => calls.setAfterDefeat(call.input)),
    signIn: os.signIn.handler(() => calls.signIn()),
    signOut: os.signOut.handler((call) => calls.signOut(call.input)),
    sendAll: os.sendAll.handler(() => calls.sendAll()),
    askForNews: os.askForNews.handler(() => calls.askForNews()),
    acknowledgeCloses: os.acknowledgeCloses.handler((call) => calls.acknowledgeCloses(call.input)),
    dismissNotice: os.dismissNotice.handler((call) => calls.dismissNotice(call.input)),
    server: {
      listAvatars: os.server.listAvatars.handler((call) => server.listAvatars(call.input)),
      createAvatar: os.server.createAvatar.handler((call) => server.createAvatar(call.input)),
      renameAvatar: os.server.renameAvatar.handler((call) => server.renameAvatar(call.input)),
      deleteAvatar: os.server.deleteAvatar.handler((call) => server.deleteAvatar(call.input)),
      readRewards: os.server.readRewards.handler((call) => server.readRewards(call.input)),
      readGoods: os.server.readGoods.handler((call) => server.readGoods(call.input)),
      callFeature: os.server.callFeature.handler((call) => server.callFeature(call.input)),
      signYes: os.server.signYes.handler((call) => server.signYes(call.input)),
    },
  });

  port.addEventListener('close', page.close, { once: true });

  new RPCHandler(router).upgrade(port);
}
