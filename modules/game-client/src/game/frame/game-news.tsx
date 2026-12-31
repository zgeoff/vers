import { Dialog, Text } from '@vers/design-system';
import { useDeviceRead } from '../../device/reads/use-device-read';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { usePlayStore } from '../../device/state/use-play-store';
import { pickAbsence } from '../../live/away/pick-absence';
import { WelcomeBack } from '../../live/away/welcome-back';
import { NoticeDialog } from '../../live/notices/notice-dialog';

// What the player is told over any screen, one thing at a time.
export function GameNews() {
  const avatar = useSavedAvatar().data;
  const isCatchingUp = usePlayStore((state) => state.status?.doing.kind === 'catching-up');
  const notices = useDeviceRead({ key: ['readNotices'], read: (device) => device.readNotices() });
  const notice = notices.data?.[0];

  if (notice) {
    return <NoticeDialog key={notice.id} notice={notice} />;
  }

  if (isCatchingUp) {
    const fights = avatar?.summary.closes.filter((close) => !close.seen).length ?? 0;

    return (
      <Dialog dismissible={false} open title="Welcome back">
        <Text>
          Catching up… {fights} {fights === 1 ? 'fight' : 'fights'} so far.
        </Text>
      </Dialog>
    );
  }

  const absence = avatar ? pickAbsence(avatar.summary) : null;
  const first = absence?.closes[0];

  return avatar && absence && first ? (
    <WelcomeBack key={first.absenceID} avatar={avatar} absence={absence} />
  ) : null;
}
