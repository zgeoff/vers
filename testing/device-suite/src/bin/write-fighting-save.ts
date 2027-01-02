import { createFolderSettings } from '@vers/device-desktop';
import { writePlayKind } from '@vers/game-client/kinds';
import invariant from 'tiny-invariant';
import { openFolderPlay } from '../open-folder-play';

// Writes the files of a desktop app whose completely offline avatar went out to fight some minutes
// ago. The app plays that time as it opens.
const [folder, minutes] = process.argv.slice(2);

invariant(folder !== undefined, "Pass the folder of the app's files, then the minutes");

const play = await openFolderPlay(folder, Number(minutes) * 60_000);

const created = await play.server.createAvatar({
  accountID: play.accountID,
  input: { name: 'Sage', way: 'trade', requestID: 'first' },
});

invariant(created.kind === 'answered' && created.value.kind === 'created', JSON.stringify(created));

const avatarID = created.value.avatar.avatarID;

await play.chooseAvatar(avatarID);

const started = await play.calls.startStage({
  avatarID,
  run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
  leavesStageID: null,
});

invariant(started.kind === 'written', JSON.stringify(started));

await play.stop();

// the page opens with this avatar
const settings = createFolderSettings(folder);

writePlayKind({ setItem: settings.write }, 'offline');

settings.write('vers-play-offline-avatar', avatarID);
process.exit(0);
