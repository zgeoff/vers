import type { DeviceOutputs, ShownFrame } from '@vers/device-contract';
import type { Swing } from '../../device/types';
import type { FightUnit } from '../../fight';

type Titles = NonNullable<DeviceOutputs['readContent']>['titles'];

interface FightUnitsInput {
  readonly fighters: ShownFrame['fighters'];
  readonly avatarName: string;
  readonly titles: Titles;
  readonly swings: ReadonlyMap<string, Swing>;
}

interface FightUnits {
  readonly avatar: FightUnit | null;
  readonly enemies: ReadonlyArray<FightUnit>;
}

// The avatar strikes the first enemy that lives, so the order of the frame is the order they die in.
export function buildFightUnits(input: FightUnitsInput): FightUnits {
  const avatar = input.fighters.find(isAvatar);
  const enemies = input.fighters.filter((fighter) => !isAvatar(fighter));

  return {
    avatar: avatar ? buildUnit(avatar, input.avatarName, input.swings) : null,
    enemies: enemies.map((enemy) =>
      buildUnit(enemy, pickEnemyTitle(input.titles, enemy.kind), input.swings),
    ),
  };
}

type Fighter = ShownFrame['fighters'][number];

function isAvatar(fighter: Fighter) {
  return fighter.id.startsWith('avatar-');
}

function buildUnit(fighter: Fighter, name: string, swings: ReadonlyMap<string, Swing>): FightUnit {
  const swing = swings.get(fighter.id);

  return {
    id: fighter.id,
    name,
    level: fighter.level,
    life: fighter.lifeMilli / 1000,
    maxLife: fighter.maxLifeMilli / 1000,
    isAlive: fighter.lifeMilli > 0,

    // no swing runs for a fighter that is held or down, and its bar stays empty
    attackSpeed: swing ? 1000 / swing.intervalMs : 0,
    lastAttackTime: swing ? swing.readyAtMs - swing.intervalMs : 0,
  };
}

function pickEnemyTitle(titles: Titles, name: string) {
  return titles.find((title) => title.kind === 'enemy' && title.name === name)?.title ?? name;
}
