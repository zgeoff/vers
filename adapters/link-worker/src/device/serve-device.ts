import { implement } from '@orpc/server';
import { RPCHandler } from '@orpc/server/message-port';
import { contract } from '@vers/device-contract';
import type { DeviceCalls, ServerCalls } from '@vers/device-contract';
import type { LinkPort } from './types';

interface ServedCalls extends DeviceCalls {
  readonly writeName: (avatarID: string, name: string) => Promise<unknown>;
  readonly setOffline: (isOffline: boolean) => void;

  // the game or a feature answered that this app is too old
  readonly askToUpdate: () => void;
}

export interface ServedPage {
  readonly calls: ServedCalls;
  readonly server: ServerCalls;
  readonly close: () => void;
}

// Answers one page's calls on its port, until the port closes.
export function serveDevice(port: LinkPort, page: ServedPage): void {
  const os = implement(contract);
  const calls = page.calls;
  const server = page.server;

  const hearOutdated = async <Answer extends { readonly kind: string }>(asked: Promise<Answer>) => {
    const answer = await asked;

    if (answer.kind === 'app-outdated') {
      calls.askToUpdate();
    }

    return answer;
  };

  // A screen's call to the game says whether there is a connection, as a delivery does. A feature is
  // another service, whose silence says nothing about the game. Neither does a refusal, because a
  // call for an account that has signed out never goes out.
  const askGame = async <Answer extends { readonly kind: string }>(asked: Promise<Answer>) => {
    const answer = await hearOutdated(asked);

    if (answer.kind === 'answered' || answer.kind === 'no-answer') {
      calls.setOffline(answer.kind === 'no-answer');
    }

    return answer;
  };

  // the save has the name too, and shows it with no connection
  const renameAvatar: ServerCalls['renameAvatar'] = async (sent) => {
    const answer = await askGame(server.renameAvatar(sent));

    if (answer.kind === 'answered' && answer.value.kind === 'renamed') {
      await calls.writeName(sent.input.avatarID, sent.input.name);
    }

    return answer;
  };

  // the device drops a deleted avatar once it asks the game about it
  const deleteAvatar: ServerCalls['deleteAvatar'] = async (sent) => {
    const answer = await askGame(server.deleteAvatar(sent));

    if (answer.kind === 'answered' && answer.value.kind === 'deleted') {
      await calls.askForNews();
    }

    return answer;
  };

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
    setAtBreak: os.setAtBreak.handler((call) => calls.setAtBreak(call.input)),
    endRun: os.endRun.handler((call) => calls.endRun(call.input)),
    signIn: os.signIn.handler(() => calls.signIn()),
    signOut: os.signOut.handler((call) => calls.signOut(call.input)),
    sendAll: os.sendAll.handler(() => calls.sendAll()),
    askForNews: os.askForNews.handler(() => calls.askForNews()),
    acknowledgeCloses: os.acknowledgeCloses.handler((call) => calls.acknowledgeCloses(call.input)),
    dismissNotice: os.dismissNotice.handler((call) => calls.dismissNotice(call.input)),
    server: {
      listAvatars: os.server.listAvatars.handler((call) => askGame(server.listAvatars(call.input))),
      createAvatar: os.server.createAvatar.handler((call) =>
        askGame(server.createAvatar(call.input)),
      ),
      renameAvatar: os.server.renameAvatar.handler((call) => renameAvatar(call.input)),
      deleteAvatar: os.server.deleteAvatar.handler((call) => deleteAvatar(call.input)),
      readRewards: os.server.readRewards.handler((call) => askGame(server.readRewards(call.input))),
      readGoods: os.server.readGoods.handler((call) => askGame(server.readGoods(call.input))),
      readNames: os.server.readNames.handler((call) => askGame(server.readNames(call.input))),
      callFeature: os.server.callFeature.handler((call) =>
        hearOutdated(server.callFeature(call.input)),
      ),
      signYes: os.server.signYes.handler((call) => hearOutdated(server.signYes(call.input))),
    },
  });

  port.addEventListener('close', page.close, { once: true });

  new RPCHandler(router).upgrade(port);
}
