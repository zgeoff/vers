import type { DeviceOutputs, ShownFrame } from '@vers/device-contract';
import type { ShownHit, Swing } from '../../device/types';
import type { FightUnit } from '../../fight';
import { pickTitle } from '../items/pick-title';

type Content = NonNullable<DeviceOutputs['readContent']>;

interface FightUnitsInput extends Pick<Content, 'effects' | 'skills' | 'titles'> {
  readonly fighters: ShownFrame['fighters'];
  readonly avatarName: string;
  readonly swings: ReadonlyMap<string, Swing>;
  readonly hits: ReadonlyArray<ShownHit>;
}

interface FightUnits {
  readonly avatar: FightUnit | null;
  readonly enemies: ReadonlyArray<FightUnit>;
}

// The avatar strikes the first enemy that lives, so the order of the frame is the order they die in.
export function buildFightUnits(input: FightUnitsInput): FightUnits {
  const avatar = input.fighters.find(isAvatar);
  const enemies = input.fighters.filter((fighter) => !isAvatar(fighter));
  const skill = input.skills.find((owned) => owned.skillID === avatar?.next.skillID);

  return {
    avatar: avatar
      ? buildUnit(
          avatar,
          { name: input.avatarName, attackName: skill?.title ?? avatar.next.skillID },
          input,
        )
      : null,

    // the content titles no skill of an enemy
    enemies: enemies.map((enemy) =>
      buildUnit(
        enemy,
        { name: pickTitle(input.titles, 'enemy', enemy.kind), attackName: 'Attack' },
        input,
      ),
    ),
  };
}

type Fighter = ShownFrame['fighters'][number];

function isAvatar(fighter: Fighter) {
  return fighter.id.startsWith('avatar-');
}

function buildUnit(
  fighter: Fighter,
  words: Pick<FightUnit, 'attackName' | 'name'>,
  shown: Pick<FightUnitsInput, 'effects' | 'hits' | 'swings'>,
): FightUnit {
  const swing = shown.swings.get(fighter.id);
  const hits = shown.hits.filter((hit) => hit.to === fighter.id);

  return {
    id: fighter.id,
    name: words.name,
    attackName: words.attackName,
    level: fighter.level,
    life: fighter.lifeMilli / 1000,
    maxLife: fighter.maxLifeMilli / 1000,
    isAlive: fighter.lifeMilli > 0,

    // no swing runs for a fighter that is held or down, and its bar stays empty
    attackSpeed: swing ? 1000 / swing.intervalMs : 0,
    lastAttackTime: swing ? swing.readyAtMs - swing.intervalMs : 0,

    effects: shown.effects
      .filter((known) => fighter.effects.some((effect) => effect.id === known.effectID))
      .map((known) => ({ id: known.effectID, title: known.title, kind: known.kind })),
    hits: hits.map((hit) => ({
      id: hit.id,
      amount: hit.lostMilli / 1000,
      isSmall: hit.effect !== null,
      lane: hit.lane,
    })),
  };
}
