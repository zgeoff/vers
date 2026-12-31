import { usePlayStore } from './use-play-store';

// what the last avatar's fight showed goes with it
export function setActiveAvatar(avatarID: string | null) {
  usePlayStore.setState((state) =>
    state.activeAvatarID === avatarID
      ? state
      : {
          activeAvatarID: avatarID,
          choice: 'waiting',
          watched: null,
          swings: new Map(),
          closedAt: new Map(),
          engagedNodeID: null,
        },
  );
}
