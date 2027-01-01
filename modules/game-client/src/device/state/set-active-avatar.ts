import { usePlayStore } from './use-play-store';

// What the last avatar's fight showed goes with it. Where its fights ended stays, for when the player
// comes back to that avatar.
export function setActiveAvatar(avatarID: string | null) {
  usePlayStore.setState((state) =>
    state.activeAvatarID === avatarID
      ? state
      : {
          activeAvatarID: avatarID,
          choice: 'waiting',
          watched: null,
          ended: null,
          swings: new Map(),
          hits: [],
          startNodeID: null,
          engagedNodeID: null,
        },
  );
}
