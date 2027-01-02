import { Icon } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ComponentType } from 'react';
import { Fragment, useId, useRef, useSyncExternalStore } from 'react';
import type { GamePath } from '../address';
import { GameLink } from '../address/game-link';
import { isWithinPath } from '../address/is-within-path';
import { useAddress } from '../address/use-address';
import { AvatarChip } from './avatar-chip';
import { countRailSlots } from './count-rail-slots';

interface RailItem {
  readonly Glyph: ComponentType<{ readonly className?: string }>;
  readonly label: string;
  readonly to: GamePath;
}

const SCREEN_ITEMS: ReadonlyArray<RailItem> = [
  { Glyph: Icon.Encounter, label: 'Engage', to: '/activity' },
  { Glyph: Icon.Respite, label: 'Respite', to: '/respite' },
  { Glyph: Icon.Explore, label: 'Explore', to: '/explore' },
  { Glyph: Icon.Avatar, label: 'Avatar', to: '/avatar' },
  { Glyph: Icon.Stash, label: 'Stash', to: '/stash' },
];

const CODEX_ITEM: RailItem = { Glyph: Icon.Wiki, label: 'Codex', to: '/codex' };
const SETTINGS_ITEM: RailItem = { Glyph: Icon.Account, label: 'Settings', to: '/settings' };

// a divider stands before each of these
const GROUP_STARTS: ReadonlySet<GamePath> = new Set<GamePath>(['/activity', '/respite', '/avatar']);

const rail = css({
  '& > *': { flexShrink: '0' },
  alignItems: 'stretch',
  bottom: { base: '0', md: 'auto' },
  display: 'flex',
  flexDirection: { base: 'row', md: 'column' },
  gap: { base: '0.5', md: '1' },
  justifyContent: 'center',
  left: { base: '0', md: 'auto' },
  paddingX: { base: '1', md: '0' },
  paddingY: '2',
  position: 'fixed',
  right: { base: '0', md: '4' },
  top: { base: 'auto', md: '[50%]' },
  transform: { md: 'translateY(-50%)' },
  // its own transition group so it stays live and on top through a route transition instead of
  // being flattened into the root snapshot and painted under the sheet's scrim
  viewTransitionName: 'nav-rail',
  zIndex: '[10]',
});

const divider = css({
  backgroundColor: 'border',
  display: { base: 'none', md: 'block' },
  height: '[1px]',
  marginX: '2',
  marginY: '1',
});

// a waiting run stands between two stages until the player says to go on
type RunState = 'going' | 'none' | 'waiting';

interface NavRailProps {
  readonly avatarName: string | null;

  // a button for each feature, below the stash
  readonly features: ReadonlyArray<RailItem>;
  readonly run: RunState;
}

export function NavRail(props: Readonly<NavRailProps>) {
  const slots = useSyncExternalStore(subscribeToResize, readRailSlots);
  const items = [...SCREEN_ITEMS, ...props.features, CODEX_ITEM];

  // the avatar and the settings always take a slot, and the button that opens the rest may take one
  const fits = items.length <= slots - 2;
  const shown = fits ? items : items.slice(0, slots - 3);

  return (
    <nav aria-label="Game navigation" className={rail}>
      <AvatarChip avatarName={props.avatarName} />
      {shown.map((item) => (
        <Fragment key={item.to}>
          {GROUP_STARTS.has(item.to) && <span aria-hidden className={divider} />}
          <RailButton run={props.run} item={item} />
        </Fragment>
      ))}
      {!fits && <MoreItems run={props.run} items={items.slice(shown.length)} />}
      <RailButton run={props.run} item={SETTINGS_ITEM} />
    </nav>
  );
}

function subscribeToResize(onChange: () => void): () => void {
  window.addEventListener('resize', onChange);

  return () => {
    window.removeEventListener('resize', onChange);
  };
}

function readRailSlots(): number {
  // every size in the menu follows the font size that the player set in the browser
  const scale = Number(getComputedStyle(document.documentElement).fontSize.replace('px', '')) / 16;

  return countRailSlots({ height: window.innerHeight / scale, width: window.innerWidth / scale });
}

interface RailButtonProps {
  readonly run: RunState;
  readonly item: RailItem;
  readonly onOpen?: () => void;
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
  height: { base: 'rail', md: '[3.5rem]' },
  justifyContent: 'center',
  position: 'relative',
  transitionDuration: 'fast',
  transitionProperty: '[color, background-color, border-color]',
  width: { base: '[3.25rem]', md: 'rail' },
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
  fontSize: { base: '[0.5625rem]', md: '2xs' },
  fontWeight: 'bold',
  letterSpacing: { base: 'normal', md: 'wider' },
  textTransform: 'uppercase',
});

const waitingMark = css({
  backgroundColor: 'accent.barrier',
  borderRadius: 'full',
  height: '2.5',
  position: 'absolute',
  right: '1.5',
  top: '1.5',
  width: '2.5',
});

function RailButton(props: Readonly<RailButtonProps>) {
  const address = useAddress();
  const item = props.item;

  // the engagement view has nothing to show without a running activity — a click would only
  // bounce off its guard, so the rail entry stays inert until one is live
  if (item.to === '/activity' && props.run === 'none') {
    return (
      <span aria-disabled="true" className={css(railButton, railButtonDisabled)}>
        <item.Glyph className={railGlyph} />
        <span className={railLabel}>{item.label}</span>
      </span>
    );
  }

  const isCurrent = isWithinPath(address.current, item.to);
  const isMarked = item.to === '/activity' && props.run === 'waiting' && !isCurrent;

  return (
    <GameLink
      {...(isMarked && { 'aria-label': `${item.label}, the run waits for you` })}
      className={css(railButton, isCurrent && railButtonActive)}
      onOpen={props.onOpen}
      to={item.to}
    >
      <item.Glyph className={railGlyph} />
      <span className={railLabel}>{item.label}</span>
      {isMarked && <span aria-hidden className={waitingMark} />}
    </GameLink>
  );
}

interface MoreItemsProps {
  readonly run: RunState;
  readonly items: ReadonlyArray<RailItem>;
}

const panel = css({
  backgroundColor: 'bg.panelElevated',
  borderColor: 'border',
  borderRadius: 'lg',
  borderWidth: '[1px]',
  bottom: { base: '[5rem]', md: '2' },
  left: 'auto',
  margin: '0',
  maxHeight: '[calc(100dvh - 6rem)]',
  overflowY: 'auto',
  padding: '2',
  position: 'fixed',
  right: { base: '2', md: '[5.5rem]' },
  top: 'auto',
});

const panelGrid = css({
  display: 'grid',
  gap: { base: '0.5', md: '1' },
  gridTemplateColumns: '[repeat(3, auto)]',
});

function MoreItems(props: Readonly<MoreItemsProps>) {
  const address = useAddress();
  const panelID = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const isCurrent = props.items.some((item) => isWithinPath(address.current, item.to));

  return (
    <>
      <button
        className={css(railButton, isCurrent && railButtonActive)}
        popoverTarget={panelID}
        type="button"
      >
        <Icon.Menu className={railGlyph} />
        <span className={railLabel}>More</span>
      </button>
      <div className={panel} id={panelID} popover="auto" ref={panelRef}>
        <div className={panelGrid}>
          {props.items.map((item) => (
            <RailButton
              key={item.to}
              run={props.run}
              item={item}
              onOpen={() => panelRef.current?.hidePopover()}
            />
          ))}
        </div>
      </div>
    </>
  );
}
