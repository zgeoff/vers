import type { ExplainAnswer } from '@vers/workshop-contract';
import { formatFighter } from './format-fighter';

export interface FighterAt {
  readonly id: string;
  readonly name: string;

  // null until something hurts the fighter, because a fight's moments name no starting life
  readonly life: number | null;
  readonly maxLife: number | null;
}

export interface FightAt {
  readonly avatar: FighterAt;
  readonly enemies: ReadonlyArray<FighterAt>;
  readonly group: number;

  // how many moments have happened
  readonly count: number;
}

const AVATAR = 'avatar-0';

// The fighters as they stand once every moment up to the given second has happened.
export function readFightAt(
  answer: Pick<ExplainAnswer, 'arrivals' | 'moments'>,
  atSeconds: number,
): FightAt {
  const later = answer.moments.findIndex((moment) => moment.atSeconds > atSeconds);
  const count = later === -1 ? answer.moments.length : later;
  const past = answer.moments.slice(0, count);

  const group = past.reduce(
    (latest, moment) => (moment.kind === 'enemies-arrived' ? moment.group : latest),
    0,
  );

  const lives = new Map(past.flatMap((moment) => collectLife(moment)));

  const maxLives = collectMaxLives(answer.moments);

  const readFighter = (id: string): FighterAt => {
    const maxLife = maxLives.get(id) ?? null;

    return { id, name: formatFighter(id), life: lives.get(id) ?? maxLife, maxLife };
  };

  const arrived = new Set(
    answer.moments
      .flatMap((moment) => collectFighters(moment))
      .filter((id) => id.startsWith(`group-${group}-`)),
  );

  const maxLife = answer.arrivals[0]?.lifeLeft ?? null;

  return {
    avatar: { id: AVATAR, name: 'Avatar', life: lives.get(AVATAR) ?? maxLife, maxLife },
    enemies: [...arrived]
      .toSorted((left, right) => left.localeCompare(right, 'en', { numeric: true }))
      .map((id) => readFighter(id)),
    group,
    count,
  };
}

type Moment = ExplainAnswer['moments'][number];

function collectLife(moment: Moment): Array<[string, number]> {
  if (moment.kind === 'hit-finished') {
    return [[moment.hit.to, moment.lost.left]];
  }

  if (moment.kind === 'hurt') {
    return [[moment.to, moment.lost.left]];
  }

  return moment.kind === 'died' ? [[moment.who, 0]] : [];
}

function collectMaxLives(moments: ReadonlyArray<Moment>) {
  const lives = new Map<string, number>();

  for (const moment of moments) {
    if (moment.kind === 'hit-finished' || moment.kind === 'hurt') {
      const id = moment.kind === 'hurt' ? moment.to : moment.hit.to;

      if (!lives.has(id)) {
        lives.set(id, moment.lost.left + moment.lost.points);
      }
    }
  }

  return lives;
}

function collectFighters(moment: Moment): Array<string> {
  if (moment.kind === 'hit-finished') {
    return [moment.hit.by, moment.hit.to];
  }

  if (moment.kind === 'hurt') {
    return [moment.by, moment.to];
  }

  if (moment.kind === 'died') {
    return [moment.who, moment.by];
  }

  return moment.kind === 'skill-used' ? [moment.by] : [];
}
