import { lazy, memo, useEffect } from 'react';
import { AddressContext } from '../address';
import { useAccountID } from '../device/reads/use-account-id';
import { useAvatarList } from '../device/reads/use-avatar-list';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import { setAskedRun } from '../device/state/set-asked-run';
import { usePlayStore } from '../device/state/use-play-store';
import { useDeviceSync } from '../device/sync/use-device-sync';
import { useGameParts } from '../device/use-game-parts';
import { usePlayTrouble } from '../device/use-play-trouble';
import { GameSheet } from '../layout';
import { FirstScreen } from '../live/session/first-screen';
import { PlayHere } from '../live/session/play-here';
import { PlayNews } from '../live/session/play-news';
import { PlayTroublePage } from '../live/session/play-trouble-page';
import { SignInLine } from '../live/session/sign-in-line';
import { SignOutEnding } from '../live/session/sign-out-ending';
import { UpdateLine } from '../live/session/update-line';
import { setSceneState } from '../rendering';
import { SatelliteStack, SceneBackdrop } from '../scene';
import { GameNews } from './frame/game-news';
import { LiveNavRail } from './frame/live-nav-rail';
import { SaveStatusLine } from './frame/save-status-line';
import { SavedMap } from './frame/saved-map';
import { pickRedirect } from './routes/pick-redirect';
import { pickRoute } from './routes/pick-route';
import { useLiveAddress } from './routes/use-live-address';

const GameWorld = memo(
  lazy(async () => {
    const world = await import('./frame/game-world');

    return { default: world.GameWorld };
  }),
);

export function Game() {
  const parts = useGameParts();
  const play = parts.play;
  const address = useLiveAddress(parts.address, play.kind);
  const trouble = usePlayTrouble();
  const accountID = useAccountID();
  const list = useAvatarList();
  const activeAvatarID = usePlayStore((state) => state.activeAvatarID);
  const signOut = usePlayStore((state) => state.signOut);
  const hasLeft = usePlayStore((state) => state.hasLeft);
  const route = pickRoute(address.current, play.kind);
  const avatars = list.avatars;
  const isComplete = list.isComplete;
  const avatarCount = avatars ? avatars.length + play.others.length : null;
  const redirect = pickRedirect({ route, activeAvatarID, avatarCount });

  const isGone =
    isComplete && avatars?.every((avatar) => avatar.avatarID !== activeAvatarID) === true;

  useDeviceSync();

  useEffect(() => {
    parts.choice.write(activeAvatarID);
  }, [activeAvatarID, parts]);

  // the other kind of play shows this list too, and can't ask for it
  useEffect(() => {
    if (accountID === null) {
      play.writeKnown([]);
    } else if (isComplete && avatars) {
      play.writeKnown(avatars);
    }
  }, [accountID, avatars, isComplete, play]);

  useEffect(() => {
    if (isGone) {
      setActiveAvatar(null);
    }
  }, [isGone]);

  useEffect(() => {
    if (typeof accountID === 'string' && redirect !== null) {
      address.replace(redirect);
    }
  }, [accountID, address, redirect]);

  useEffect(() => {
    if (route) {
      document.title = route.title;

      setSceneState([route]);
    }
  }, [route]);

  // A start that still waits is over as soon as the player goes elsewhere, before the next screen
  // shows, so neither the old screen nor a step back to it makes it.
  useEffect(
    () =>
      parts.address.subscribe(() => {
        if (parts.address.read() !== '/explore/current') {
          setAskedRun(null);
        }
      }),
    [parts],
  );

  if (trouble !== null) {
    return <PlayTroublePage trouble={trouble} />;
  }

  if (signOut !== null && (accountID === null || signOut.step !== 'leaving')) {
    return <SignOutEnding signOut={signOut} />;
  }

  // an unknown address says so to everyone
  if (accountID === null && route?.path !== null) {
    return <FirstScreen />;
  }

  // the settings stay open to a player whose game has left, with the way to log out
  if (hasLeft && signOut === null && route?.path !== '/settings') {
    return (
      <AddressContext value={address}>
        <GameNews />
        <PlayHere />
      </AddressContext>
    );
  }

  return (
    <AddressContext value={address}>
      <SavedMap />
      <SceneBackdrop world={parts.scene === 'on' ? <GameWorld /> : null} />
      <SatelliteStack />
      <SaveStatusLine />
      {/* a sign-out asks its own question there, and one dialog opens at a time */}
      {route?.path !== '/settings' && <GameNews />}
      <LiveNavRail />
      {route?.presentation === 'ambient' ? (
        <GameSheet
          onClose={() => {
            address.open('/explore');
          }}
        >
          <PlayNews />
          <SignInLine />
          <UpdateLine />
          <route.Page />
        </GameSheet>
      ) : (
        route && (
          <>
            <PlayNews />
            <SignInLine />
            <UpdateLine />
            <route.Page />
          </>
        )
      )}
    </AddressContext>
  );
}
