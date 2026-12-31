import { Heading } from '@vers/design-system';
import { AvatarPanel, AvatarProgression } from '../../avatar';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { collectUnsettledCloses } from '../rewards/collect-unsettled-closes';
import { pickProgression } from './pick-progression';

export function AvatarPage() {
  const avatar = useSavedAvatar().data;
  const progression = avatar ? pickProgression(avatar) : null;

  return (
    <AvatarPanel
      heading={
        <section>
          <Heading level={1}>{avatar?.identity.name ?? ''}</Heading>
        </section>
      }
      progression={
        avatar && progression ? (
          <AvatarProgression
            isSettling={collectUnsettledCloses(avatar).length > 0}
            level={progression.level}
            xp={progression.xp}
          />
        ) : null
      }
    />
  );
}
