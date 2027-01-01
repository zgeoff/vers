interface SavedFight {
  readonly avatarID: string;
  readonly closeID: string;
  readonly device: string;
  readonly historyID: string;

  // an open fight's time goes on after its last save, so the saves give only the least of it
  readonly isOpen: boolean;
  readonly playedMs: number;
}

interface ToldLoss {
  readonly device: string;
  readonly id: string;
  readonly reason: string;
  readonly lost: { readonly fights: number; readonly playedMs: number } | null;
}

export interface LossRecord {
  readonly saves: ReadonlyArray<SavedFight>;
  readonly settled: ReadonlyArray<{ readonly avatarID: string; readonly closeID: string }>;
  readonly notices: ReadonlyArray<ToldLoss>;

  // the device of each sign-in, in order
  readonly signIns: ReadonlyArray<string>;

  // the entries that the player agreed to lose at a sign-out
  readonly signedAway: ReadonlyArray<string>;
}

// Play may go unpaid only when another device took the account and this one said how much was lost, or
// when the player signed it away.
export function collectUntoldLosses(record: LossRecord): Array<string> {
  const paid = new Set(record.settled.map((row) => `${row.avatarID}/${row.closeID}`));
  const agreed = new Set(record.signedAway);

  const lost = record.saves.filter((save) => !paid.has(`${save.avatarID}/${save.closeID}`));

  const isTold = (save: SavedFight) =>
    record.notices.some(
      (notice) =>
        notice.device === save.device &&
        notice.id === save.historyID &&
        findFault(notice, collectOwn(notice, lost), record.signIns, agreed) === null,
    );

  const untold = lost
    .filter((save) => !agreed.has(save.closeID) && !isTold(save))
    .map((save) => `${save.avatarID}/${save.closeID}`);

  const faults = record.notices.flatMap((notice) => {
    const fault = findFault(notice, collectOwn(notice, lost), record.signIns, agreed);

    return fault === null ? [] : [`${notice.device} ${notice.id} ${fault}`];
  });

  return [...new Set([...untold, ...faults])];
}

// what is wrong with a notice, or null when the recorded play explains it
function findFault(
  notice: ToldLoss,
  own: ReadonlyArray<SavedFight>,
  signIns: ReadonlyArray<string>,
  agreed: ReadonlySet<string>,
) {
  const said = notice.lost ?? { fights: 0, playedMs: 0 };
  const playedMs = own.reduce((sum, save) => sum + save.playedMs, 0);

  // the player agreed to lose this play, and a sign-out with no answer may still have reached the game
  const isAgreed = notice.reason === 'signed-out' && own.every((save) => agreed.has(save.closeID));

  if (notice.reason !== 'taken-over' && !isAgreed) {
    return `says ${notice.reason}`;
  }

  if (!isAgreed && signIns.every((device) => device === notice.device)) {
    return 'says taken-over with no other device';
  }

  if (said.fights !== own.length) {
    return `says ${said.fights} fights of ${own.length}`;
  }

  const isRight = own.some((save) => save.isOpen)
    ? said.playedMs >= playedMs
    : said.playedMs === playedMs;

  return isRight ? null : `says ${said.playedMs} ms of ${playedMs}`;
}

function collectOwn(notice: ToldLoss, lost: ReadonlyArray<SavedFight>) {
  return lost.filter((save) => save.device === notice.device && save.historyID === notice.id);
}
