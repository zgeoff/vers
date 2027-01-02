interface WindowSize {
  readonly height: number;
  readonly width: number;
}

// the width from which the menu stands along the side, as the theme's `md` breakpoint
const SIDE_MENU_FROM = 768;

// a button and the gap after it
const SIDE_SLOT = 60;
const BOTTOM_SLOT = 54;

// the padding at both ends, and along the side the dividers too, less the gap after the last button
const SIDE_SPARE = 51;
const BOTTOM_SPARE = 6;

// the avatar, one screen, the button that opens the rest, and the settings
const LEAST = 4;

// how many of the menu's buttons a window has room for, the avatar's included
export function countRailSlots(size: WindowSize): number {
  const slots =
    size.width >= SIDE_MENU_FROM
      ? (size.height - SIDE_SPARE) / SIDE_SLOT
      : (size.width - BOTTOM_SPARE) / BOTTOM_SLOT;

  return Math.max(LEAST, Math.floor(slots));
}
