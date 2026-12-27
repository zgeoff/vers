import type { FightMoment } from '@vers/fight';
import { match } from 'ts-pattern';

export function createTrace(limit: number) {
  const moments: Array<ReturnType<typeof toMoment>> = [];
  const waves: Array<{ clearedAtSeconds: number | null; lifeLeft: number | undefined }> = [];
  let total = 0;
  let started = 0;
  let life: number | undefined;

  const onMoment = (moment: FightMoment) => {
    if (limit > 0) {
      moments[total % limit] = toMoment(moment);
    }

    total++;

    if (moment.kind === 'wave-began') {
      started++;
    }

    if (
      (moment.kind === 'hit-finished' && moment.hit.to === 'avatar-0') ||
      (moment.kind === 'hurt' && moment.to === 'avatar-0')
    ) {
      life = moment.lost.leftMilli / 1000;
    }

    if (moment.kind === 'wave-cleared') {
      waves.push({ clearedAtSeconds: moment.atUs / 1_000_000, lifeLeft: life });
    }
  };

  const buildTrace = (maxLife: number, lifeLeft: number) => {
    const start = limit > 0 ? total % limit : 0;
    const tail = total > limit ? [...moments.slice(start), ...moments.slice(0, start)] : moments;

    if (started > waves.length) {
      waves.push({ clearedAtSeconds: null, lifeLeft });
    }

    return {
      waves: waves.map((wave) => ({
        clearedAtSeconds: wave.clearedAtSeconds,
        lifeLeft: wave.lifeLeft ?? maxLife,
      })),
      moments: tail,
      momentsLeftOut: total - tail.length,
    };
  };

  return { onMoment, buildTrace };
}

function toMoment(moment: FightMoment) {
  const atSeconds = moment.atUs / 1_000_000;

  return match(moment)
    .with(
      { kind: 'wave-began' },
      { kind: 'wave-cleared' },
      { kind: 'died' },
      { kind: 'skill-used' },
      (entry) => {
        const { atUs, ...details } = entry;

        return { ...details, atSeconds };
      },
    )
    .with({ kind: 'hurt' }, (entry) => ({
      kind: entry.kind,
      by: entry.by,
      to: entry.to,
      effect: entry.effect,
      atSeconds,
      lost: { points: entry.lost.lostMilli / 1000, left: entry.lost.leftMilli / 1000 },
    }))
    .with({ kind: 'hit-finished' }, (entry) => {
      const { damageMilli, ...details } = entry.hit;

      return {
        kind: entry.kind,
        atSeconds,
        hit: { ...details, damage: damageMilli / 1000 },
        lost: { points: entry.lost.lostMilli / 1000, left: entry.lost.leftMilli / 1000 },
      };
    })
    .exhaustive();
}
