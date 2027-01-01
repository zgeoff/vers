import { Dialog, Text } from '@vers/design-system';
import { useAccountID } from '../../device/reads/use-account-id';
import { useDeviceRead } from '../../device/reads/use-device-read';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { setClosedCatchUp } from '../../device/state/set-closed-catch-up';
import { usePlayStore } from '../../device/state/use-play-store';
import { formatDuration } from '../../live/away/format-duration';
import { pickAbsence } from '../../live/away/pick-absence';
import { WelcomeBack } from '../../live/away/welcome-back';
import { NoticeDialog } from '../../live/notices/notice-dialog';

// What the player is told over any screen, one thing at a time.
export function GameNews() {
  const avatar = useSavedAvatar().data;
  const doing = usePlayStore((state) => state.status?.doing);
  const closedCatchUpMs = usePlayStore((state) => state.closedCatchUpMs);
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

  if (doing?.kind === 'catching-up') {
    if (closedCatchUpMs === doing.fromMs) {
      return null;
    }

    const fights =
      (isOwn ? avatar : null)?.summary.closes.filter((close) => !close.seen).length ?? 0;

    return (
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setClosedCatchUp(doing.fromMs);
          }
        }}
        open
        title="Welcome back"
      >
        <Text>
          Catching up… {fights} {fights === 1 ? 'fight' : 'fights'} so far.
        </Text>
        <Text>{formatDuration(doing.toMs - doing.atMs)} left to play.</Text>
      </Dialog>
    );
  }

  const absence = avatar && isOwn ? pickAbsence(avatar.summary) : null;

  return avatar && absence ? (
    <WelcomeBack key={absence.absenceID} avatar={avatar} absence={absence} />
  ) : null;
}
