import { expect, onTestFinished, test } from 'bun:test';
import { startWorld } from '@vers/core-simulator';
import { until } from '@vers/core-simulator/with-device';
import { buildGoldContent } from '@vers/rules/fixtures';
import { playFights } from '../test-utils/play-fights';
import { rankLeavers } from './rank-leavers';
import { readFights } from './read-fights';

test('it puts the highest share of left and replaced fights first', () => {
  const ranking = rankLeavers([
    ...Array.from({ length: 100 }, () => ({ avatarID: 'straight', end: 'ended' as const })),
    ...Array.from({ length: 60 }, () => ({ avatarID: 'leaver', end: 'ended' as const })),
    ...Array.from({ length: 20 }, () => ({ avatarID: 'leaver', end: 'left' as const })),
    ...Array.from({ length: 20 }, () => ({ avatarID: 'leaver', end: 'replaced' as const })),
    ...Array.from({ length: 45 }, () => ({ avatarID: 'sometimes', end: 'ended' as const })),
    ...Array.from({ length: 5 }, () => ({ avatarID: 'sometimes', end: 'left' as const })),
  ]);

  expect(ranking).toStrictEqual({
    avatars: [
      { avatarID: 'leaver', fights: 100, abandoned: 40, share: 0.4 },
      { avatarID: 'sometimes', fights: 50, abandoned: 5, share: 0.1 },
      { avatarID: 'straight', fights: 100, abandoned: 0, share: 0 },
    ],
    shareOfAll: 0.18,
    leftOut: 0,
  });
});

test('it leaves out an avatar with under 50 fights, and counts it in the share of all', () => {
  const ranking = rankLeavers([
    ...Array.from({ length: 49 }, () => ({ avatarID: 'new', end: 'left' as const })),
    ...Array.from({ length: 51 }, () => ({ avatarID: 'old', end: 'ended' as const })),
  ]);

  expect(ranking).toStrictEqual({
    avatars: [{ avatarID: 'old', fights: 51, abandoned: 0, share: 0 }],
    shareOfAll: 0.49,
    leftOut: 1,
  });
});

test('it has no share of all with no fights', () => {
  expect(rankLeavers([])).toStrictEqual({ avatars: [], shareOfAll: null, leftOut: 0 });
});

test('it puts the player who leaves each losing fight above the one who plays straight', async () => {
  const world = await startWorld();

  onTestFinished(() => world.stop());

  const content = buildGoldContent();

  // wolves that win nearly every fight
  const archetypes = content.encounter.archetypes.map((enemy) => ({
    ...enemy,
    skills: enemy.skills.map((skill) => ({ ...skill, leastMilli: 0, mostMilli: 400_000 })),
  }));

  await world.releaseContent({ ...content, encounter: { ...content.encounter, archetypes } });

  const device = await world.open();
  const straight = await world.createSecondAvatar();

  await playFights(world, device, { avatarID: world.id, count: 2, leavesLosses: true });
  await playFights(world, device, { avatarID: straight, count: 2, leavesLosses: false });

  await until(async () => {
    world.advance(1000);

    await world.recover();

    const page = await world.fights.list({ afterID: null });

    return page.fights.length >= 4;
  }, 4000);

  const fights = await readFights(world.fights);

  // 25 such evenings, because the ranking leaves out an avatar with under 50 fights
  const ranking = rankLeavers(Array.from({ length: 25 }, () => fights).flat());

  expect(ranking).toStrictEqual({
    avatars: [
      { avatarID: world.id, fights: 50, abandoned: 50, share: 1 },
      { avatarID: straight, fights: 50, abandoned: 0, share: 0 },
    ],
    shareOfAll: 0.5,
    leftOut: 0,
  });
});
