import { Heading, Spinner } from '@vers/design-system';
import { AvatarPanel, AvatarProgression, StatTable } from '../../avatar';
import { useContent } from '../../device/reads/use-content';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { usePlayStore } from '../../device/state/use-play-store';
import { collectUnsettledCloses } from '../rewards/collect-unsettled-closes';
import { buildStatRows } from './build-stat-rows';
import { Equipment } from './equipment';
import { pickBuilds } from './pick-builds';
import { pickProgression } from './pick-progression';
import { Skills } from './skills';

export function AvatarPage() {
  const avatar = useSavedAvatar().data;
  const content = useContent().data;
  const watched = usePlayStore((state) => state.watched);
  const progression = avatar ? pickProgression(avatar, watched) : null;
  const builds = avatar ? pickBuilds(avatar) : null;

  return (
    <AvatarPanel
      equipment={
        avatar && content ? (
          <Equipment avatar={avatar} content={content} key={avatar.identity.avatarID} />
        ) : (
          <Spinner />
        )
      }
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
      skills={
        avatar && content ? (
          <Skills avatar={avatar} key={avatar.identity.avatarID} skills={content.skills} />
        ) : (
          <Spinner />
        )
      }
      stats={
        builds?.next && content ? (
          <StatTable rows={buildStatRows(builds.next, builds.running, content.stats)} />
        ) : (
          <Spinner />
        )
      }
    />
  );
}
