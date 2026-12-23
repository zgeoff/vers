import type { DeviceView, PlayRecord, PlayerRecord } from '../types';

export interface WorldAtRest {
  readonly device: DeviceView;
  readonly play: PlayRecord;
  readonly player: PlayerRecord;
}

// The rules that hold for honest play once a device is back online, has stopped fighting, and the
// game has settled everything it received.
export function collectViolations(world: Readonly<WorldAtRest>): ReadonlyArray<string> {
  const device = world.device;
  const play = world.play;
  const player = world.player;

  const missingClears = play.deliveredClears.filter(
    (place) => !player.clearedPlaces.includes(place),
  );

  const candidates = [
    play.missingFights.length > 0 && `play was lost in ${play.missingFights.join(', ')}`,
    player.xp < play.deliveredXP &&
      `${play.deliveredXP} XP was delivered and only ${player.xp} was paid`,
    player.xp > play.deliveredXP &&
      `${play.deliveredXP} XP was delivered and ${player.xp} was paid`,
    player.items.length !== play.deliveredItems &&
      `${play.deliveredItems} items were delivered and ${player.items.length} were paid`,
    missingClears.length > 0 && `the clears of ${missingClears.join(', ')} were not counted`,
    player.heldFights.length > 0 && `honest fights are held: ${player.heldFights.join(', ')}`,
    player.rejectedFights.length > 0 &&
      `honest fights were rejected: ${player.rejectedFights.join(', ')}`,
    device.notices.includes('play-refused') && 'the device told the player their play was refused',
    device.fightingAt !== null && `a stopped fight is running at ${device.fightingAt}`,
  ];

  return candidates.filter((candidate) => candidate !== false);
}
