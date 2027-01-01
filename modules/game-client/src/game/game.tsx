import { lazy, memo, useEffect } from 'react';
import { AddressContext } from '../address';
import { useAccountID } from '../device/reads/use-account-id';
import { useAvatarList } from '../device/reads/use-avatar-list';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import { setStartAsked } from '../device/state/set-start-asked';
import { usePlayStore } from '../device/state/use-play-store';
import { useDeviceSync } from '../device/sync/use-device-sync';
import { useGameParts } from '../device/use-game-parts';
import { GameSheet } from '../layout';
import { PlayHere } from '../live/session/play-here';
import { SignInLine } from '../live/session/sign-in-line';
import { SignOutEnding } from '../live/session/sign-out-ending';
import { UpdateLine } from '../live/session/update-line';
import { setSceneState } from '../rendering';
import { SatelliteStack, SceneBackdrop } from '../scene';
import { CentredMessage } from './frame/centred-message';
import { GameNews } from './frame/game-news';
import { LiveNavRail } from './frame/live-nav-rail';
import { SaveStatusLine } from './frame/save-status-line';
import { RouteScreen } from './route-screen';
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
  const address = useLiveAddress(parts.address);
  const accountID = useAccountID();
  const list = useAvatarList();
  const activeAvatarID = usePlayStore((state) => state.activeAvatarID);
  const signOut = usePlayStore((state) => state.signOut);
  const hasLeft = usePlayStore((state) => state.hasLeft);
  const route = pickRoute(address.current);
  const screen = route?.screen;
  const avatars = list.avatars;
  const redirect = pickRedirect({ route, activeAvatarID, avatarCount: avatars?.length ?? null });

  const isGone =
    list.isComplete && avatars?.every((avatar) => avatar.avatarID !== activeAvatarID) === true;

  useDeviceSync();

  useEffect(() => {
    parts.choice.write(activeAvatarID);
  }, [activeAvatarID, parts]);

  useEffect(() => {
    if (isGone) {
      setActiveAvatar(null);
    }
  }, [isGone]);

  useEffect(() => {
    if (typeof accountID === 'string' && redirect !== null) {
      parts.address.replace(redirect);
    }
  }, [accountID, parts, redirect]);

  useEffect(() => {
    if (route) {
      document.title = route.title;

      setSceneState([route]);
    }
  }, [route]);

  // a start that still waits is over once the player goes elsewhere, so no step back makes it
  useEffect(() => {
    if (screen !== 'explore-current') {
      setStartAsked(false);
    }
  }, [screen]);

  if (signOut !== null && (accountID === null || signOut.step !== 'leaving')) {
    return <SignOutEnding signOut={signOut} />;
  }

  if (accountID === null) {
    return (
      <CentredMessage
        action="Sign in"
        onAct={() => {
          parts.openSignIn();
        }}
        text="Signing in brings your game here. Play that another device hasn’t sent yet is lost."
        title="Sign in to play"
      />
    );
  }

  if (hasLeft && signOut === null) {
    return (
      <>
        <GameNews />
        <PlayHere />
      </>
    );
  }

  return (
    <AddressContext value={address}>
      <SceneBackdrop world={<GameWorld />} />
      <SatelliteStack />
      <SaveStatusLine />
      {/* a sign-out asks its own question there, and one dialog opens at a time */}
      {route?.screen !== 'settings' && <GameNews />}
      <LiveNavRail />
      {route?.presentation === 'ambient' ? (
        <GameSheet
          onClose={() => {
            address.open('/explore');
          }}
        >
          <SignInLine />
          <UpdateLine />
          <RouteScreen route={route} />
        </GameSheet>
      ) : (
        route && (
          <>
            <SignInLine />
            <UpdateLine />
            <RouteScreen route={route} />
          </>
        )
      )}
    </AddressContext>
  );
}
