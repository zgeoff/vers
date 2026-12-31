import { usePlayStore } from './use-play-store';

// what the last avatar's fight showed goes with it
export function setActiveAvatar(avatarID: string | null) {
  usePlayStore.setState((state) =>
    state.activeAvatarID === avatarID
      ? state
      : {
          activeAvatarID: avatarID,
          choiceRefusal: null,
          watched: null,
          swings: new Map(),
          engagedNodeID: null,
        },
  );
}
