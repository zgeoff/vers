import { useAccountID } from '../../device/reads/use-account-id';
import { useDeviceRead } from '../../device/reads/use-device-read';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { usePlayStore } from '../../device/state/use-play-store';
import { pickAbsence } from '../../live/away/pick-absence';
import { WelcomeBack } from '../../live/away/welcome-back';
import { NoticeDialog } from '../../live/notices/notice-dialog';
import { StopDialog } from '../../live/session/stop-dialog';

// What the player is told over any screen, one thing at a time.
export function GameNews() {
  const avatar = useSavedAvatar().data;
  const doing = usePlayStore((state) => state.status?.doing);
  const hasClosedStop = usePlayStore((state) => state.hasClosedStop);
  const notices = useDeviceRead({ key: ['readNotices'], read: (device) => device.readNotices() });
  const accountID = useAccountID();
  const hasLeft = usePlayStore((state) => state.hasLeft);

  // what was read for the account before stays until the next read
  const isOwn = avatar?.identity.accountID === accountID;
  const notice = notices.data?.find((told) => told.accountID === accountID);

  if (notice) {
    return <NoticeDialog key={notice.id} notice={notice} />;
  }

  // the avatar goes on elsewhere, or belongs to an account that has signed out
  if (hasLeft) {
    return null;
  }

  // only these two end a run for good, and the line above each screen says every other stop
  if (
    doing?.kind === 'stopped' &&
    (doing.reason === 'cannot-save' || doing.reason === 'step-differs') &&
    !hasClosedStop
  ) {
    return <StopDialog reason={doing.reason} />;
  }

  // the time away isn't over yet, and a line above each screen says how far it has come
  if (doing?.kind === 'catching-up') {
    return null;
  }

  const absence = avatar && isOwn ? pickAbsence(avatar.summary) : null;

  return avatar && absence ? (
    <WelcomeBack key={absence.absenceID} avatar={avatar} absence={absence} />
  ) : null;
}
