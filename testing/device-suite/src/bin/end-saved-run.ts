import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { openFolderPlay } from '../open-folder-play';

// Plays the time away in the files of a desktop app until the avatar owns an item, and ends its run.
// The app then opens with an avatar at rest, and has no time away to tell of.
const [folder] = process.argv.slice(2);

invariant(folder !== undefined, "Pass the folder of the app's files");

const play = await openFolderPlay(folder, 0);
const [listed] = await play.calls.listAvatars();

invariant(listed, 'The save has no avatar');

const avatarID = listed.avatarID;

await play.chooseAvatar(avatarID);

await waitFor(
  async () => {
    const goods = await play.server.readGoods({
      accountID: play.accountID,
      input: { avatarID, afterID: null },
    });

    invariant(goods.kind === 'answered' && goods.value.gear.length > 0, JSON.stringify(goods));
  },
  { timeoutMs: 60_000 },
);

const rested = await waitFor(
  async () => {
    const avatar = await play.calls.readAvatar({ avatarID });

    invariant(avatar, 'The avatar is gone');

    if (avatar.play.openStage !== null || avatar.play.plan?.repeats) {
      await play.calls.leaveStage({ avatarID, stageID: avatar.play.openStage?.stageID ?? '0_0' });

      throw new Error('The run has not ended yet');
    }

    return avatar;
  },
  { timeoutMs: 60_000 },
);

await play.calls.acknowledgeCloses({
  avatarID,
  historyID: rested.identity.historyID,
  displayedIDs: rested.summary.closes.map((close) => close.entryID),
});

await play.stop();

process.exit(0);
