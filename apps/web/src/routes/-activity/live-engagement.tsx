import type { FightUnit } from '@vers/game-client/fight';
import { EngagementView } from '@vers/game-client/fight';
import { toAttacksPerSecond } from '@vers/game-utils';
import { useActivity, useAvatar, useCombatElapsed } from '@vers/idle-client';
import type { AvatarSnapshot, EnemySnapshot } from '@vers/idle-core';

interface LiveEngagementProps {
  readonly avatarName?: string;
  readonly onEndRun?: () => void;
}

export function LiveEngagement(props: Readonly<LiveEngagementProps>) {
  const activity = useActivity();
  const avatar = useAvatar();
  const elapsed = useCombatElapsed();

  if (activity === null || avatar === null) {
    return <EngagementView fight={null} />;
  }

  const waves = activity.waves.length;
  const cleared = waves - activity.wavesRemaining;

  return (
    <EngagementView
      fight={{
        avatar: { ...toAvatarUnit(avatar), name: props.avatarName ?? avatar.name },
        elapsed,
        // Enemies render in kill order so the next target reads left-to-right.
        enemies:
          activity.currentWave?.enemies.toReversed().map((enemy) => toEnemyUnit(enemy)) ?? [],
        name: activity.name,
        progress: `${cleared} of ${waves} waves cleared · ${activity.enemiesRemaining} enemies left`,
        xp: activity.rewards.xp,
      }}
      {...(props.onEndRun && { onEndRun: props.onEndRun })}
    />
  );
}

function toAvatarUnit(avatar: AvatarSnapshot): FightUnit {
  return {
    attackName: 'Strike',
    attackSpeed: toAttacksPerSecond(avatar.mainHandAttack?.speedPerMille ?? 0),
    effects: [],
    hits: [],
    id: avatar.id,
    isAlive: avatar.isAlive,
    lastAttackTime: avatar.behaviours.avatar_weapon_attack?.lastAttackTime ?? 0,
    level: avatar.level,
    life: avatar.life,
    maxLife: avatar.maxLife,
    name: avatar.name,
  };
}

function toEnemyUnit(enemy: EnemySnapshot): FightUnit {
  return {
    attackName: 'Attack',
    attackSpeed: toAttacksPerSecond(enemy.primaryAttack.speedPerMille),
    effects: [],
    hits: [],
    id: enemy.id,
    isAlive: enemy.isAlive,
    lastAttackTime: enemy.behaviours.enemy_primary_attack?.lastAttackTime ?? 0,
    level: enemy.level,
    life: enemy.life,
    maxLife: enemy.maxLife,
    name: enemy.name,
  };
}
