import { Icon } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ComponentType } from 'react';
import type { GamePath } from '../address';
import { GameLink } from '../address/game-link';
import { isWithinPath } from '../address/is-within-path';
import { useAddress } from '../address/use-address';
import { AvatarChip } from './avatar-chip';

interface RailItem {
  readonly Glyph: ComponentType<{ readonly className?: string }>;
  readonly label: string;
  readonly to: GamePath;
}

const PLAY_GROUP: ReadonlyArray<RailItem> = [
  { Glyph: Icon.Encounter, label: 'Engage', to: '/activity' },
];

const PLACE_GROUP: ReadonlyArray<RailItem> = [
  { Glyph: Icon.Respite, label: 'Respite', to: '/respite' },
  { Glyph: Icon.Explore, label: 'Explore', to: '/explore' },
];

const OWN_ITEMS: ReadonlyArray<RailItem> = [
  { Glyph: Icon.Avatar, label: 'Avatar', to: '/avatar' },
  { Glyph: Icon.Stash, label: 'Stash', to: '/stash' },
];

const HELP_ITEMS: ReadonlyArray<RailItem> = [
  { Glyph: Icon.Wiki, label: 'Codex', to: '/codex' },
  { Glyph: Icon.Account, label: 'Settings', to: '/settings' },
];

const rail = css({
  // a small window scrolls the buttons, in place of squeezing them
  '& > *': { flexShrink: '0' },
  alignItems: 'stretch',
  // a narrow window has the rail along its bottom, and a wide one at its right edge
  bottom: { base: '0', md: 'auto' },
  display: 'flex',
  flexDirection: { base: 'row', md: 'column' },
  gap: '2',
  left: { base: '0', md: 'auto' },
  maxHeight: '[100dvh]',
  overflow: 'auto',
  paddingX: { base: '2', md: '0' },
  paddingY: '2',
  position: 'fixed',
  right: { base: '0', md: '4' },
  scrollbarWidth: '[none]',
  top: { base: 'auto', md: '[50%]' },
  transform: { md: 'translateY(-50%)' },
  // its own transition group so it stays live and on top through a route transition instead of
  // being flattened into the root snapshot and painted under the sheet's scrim
  viewTransitionName: 'nav-rail',
  zIndex: '[10]',
});

const divider = css({
  backgroundColor: 'border',
  height: { base: 'auto', md: '[1px]' },
  marginX: { base: '1', md: '2' },
  marginY: { base: '2', md: '1' },
  width: { base: '[1px]', md: 'auto' },
});

interface NavRailProps {
  readonly avatarName: string | null;

  // a button for each feature, below the stash
  readonly features: ReadonlyArray<RailItem>;
  readonly hasActivity: boolean;
}

export function NavRail(props: Readonly<NavRailProps>) {
  const groups = [PLAY_GROUP, PLACE_GROUP, [...OWN_ITEMS, ...props.features, ...HELP_ITEMS]];

  return (
    <nav aria-label="Game navigation" className={rail}>
      <AvatarChip avatarName={props.avatarName} />
      <span aria-hidden className={divider} />
      {groups.map((group, index) => (
        <RailGroup
          key={group[0]?.to ?? index}
          hasActivity={props.hasActivity}
          items={group}
          showDivider={index > 0}
        />
      ))}
    </nav>
  );
}

interface RailGroupProps {
  readonly hasActivity: boolean;
  readonly items: ReadonlyArray<RailItem>;
  readonly showDivider: boolean;
}

// css() merges these, so one colour of each remains. Two classes that set the same property apply in
// the order of the style sheet, whichever comes last on the element.
const railButton = css.raw({
  alignItems: 'center',
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: 'md',
  borderWidth: '[1px]',
  color: 'text.muted',
  cursor: '[pointer]',
  display: 'flex',
  flexDirection: 'column',
  gap: '1',
  height: 'rail',
  justifyContent: 'center',
  paddingX: '2',
  paddingY: '2',
  transitionDuration: 'fast',
  transitionProperty: '[color, background-color, border-color]',
  width: 'rail',
  _hover: { borderColor: 'border.strong', color: 'text.primary' },
});

const railButtonActive = css.raw({
  backgroundColor: 'text.primary',
  borderColor: 'text.primary',
  color: 'bg.panel',
  _hover: { borderColor: 'text.primary', color: 'bg.panel' },
});

const railButtonDisabled = css.raw({
  cursor: '[not-allowed]',
  opacity: '[0.4]',
  _hover: { borderColor: 'border', color: 'text.muted' },
});

const railGlyph = css({ fontSize: '2xl', lineHeight: '[1]' });

const railLabel = css({
  fontFamily: 'display',
  fontSize: '2xs',
  fontWeight: 'bold',
  letterSpacing: 'wider',
  textTransform: 'uppercase',
});

function RailGroup(props: Readonly<RailGroupProps>) {
  const address = useAddress();

  return (
    <>
      {props.showDivider ? <span aria-hidden className={divider} /> : null}
      {props.items.map((item) =>
        // the engagement view has nothing to show without a running activity — a click would only
        // bounce off its guard, so the rail entry stays inert until one is live
        item.to === '/activity' && !props.hasActivity ? (
          <span key={item.to} aria-disabled="true" className={css(railButton, railButtonDisabled)}>
            <item.Glyph className={railGlyph} />
            <span className={railLabel}>{item.label}</span>
          </span>
        ) : (
          <GameLink
            key={item.to}
            className={css(railButton, isWithinPath(address.current, item.to) && railButtonActive)}
            to={item.to}
          >
            <item.Glyph className={railGlyph} />
            <span className={railLabel}>{item.label}</span>
          </GameLink>
        ),
      )}
    </>
  );
}
