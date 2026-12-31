import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, Text } from '@vers/design-system';
import { SAVE_KEY } from '../../device/constants';
import { useAvatarList } from '../../device/reads/use-avatar-list';
import { useGameParts } from '../../device/use-game-parts';
import { formatNotice } from './format-notice';
import type { Notice } from './format-notice';

// one thing that the device has to tell the player, until they close it
export function NoticeDialog(props: Readonly<{ notice: Notice }>) {
  const device = useGameParts().device;
  const queryClient = useQueryClient();
  const avatars = useAvatarList().avatars ?? [];
  const named = avatars.find((avatar) => avatar.avatarID === props.notice.avatarID);
  const told = formatNotice(props.notice, named?.name ?? 'your avatar');

  const dismiss = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      await device.dismissNotice({ noticeID: props.notice.id });
      await queryClient.invalidateQueries({ queryKey: [SAVE_KEY] });
    },
  });

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          dismiss.mutate();
        }
      }}
      open={dismiss.isIdle || dismiss.isError}
      title={told.title}
    >
      <Text>{told.text}</Text>
      {told.loss !== null && <Text>{told.loss}</Text>}
    </Dialog>
  );
}
