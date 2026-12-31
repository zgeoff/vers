import type { ExplainAnswer } from '@vers/workshop-contract';
import { formatFighter } from './format-fighter';

export interface FighterAt {
  readonly id: string;
  readonly name: string;

  // null until something hurts the fighter, because a fight's moments name no starting life
  readonly life: number | null;
  readonly maxLife: number | null;
}

interface FightAt {
  readonly avatar: FighterAt;

  // the last group to arrive, and every enemy still alive from the ones before it
  readonly enemies: ReadonlyArray<FighterAt>;
}

const AVATAR = 'avatar-0';

// The fighters as they stand once the given number of moments has happened.
export function readFightAt(
  answer: Pick<ExplainAnswer, 'arrivals' | 'moments'>,
  count: number,
): FightAt {
  const past = answer.moments.slice(0, count);

  // a long fight leaves its first moments out, so its first groups arrive before any moment here
  const early = answer.arrivals.length - collectGroups(answer.moments).length;

  const groups = [
    ...answer.arrivals.slice(0, early).map((arrival) => arrival.group),
    ...collectGroups(past),
  ];

  const lives = new Map(past.flatMap((moment) => collectLife(moment)));

  const maxLives = collectMaxLives(answer.moments);

  const readFighter = (id: string): FighterAt => {
    const maxLife = maxLives.get(id) ?? null;

    return { id, name: formatFighter(id), life: lives.get(id) ?? maxLife, maxLife };
  };

  const everyone = new Set(answer.moments.flatMap((moment) => collectFighters(moment)));

  const isShown = (id: string) =>
    groups.some(
      (group) =>
        id.startsWith(`group-${group}-`) && (group === groups.at(-1) || lives.get(id) !== 0),
    );

  const maxLife = answer.arrivals[0]?.lifeLeft ?? null;

  return {
    avatar: { id: AVATAR, name: 'Avatar', life: lives.get(AVATAR) ?? maxLife, maxLife },
    enemies: [...everyone]
      .filter((id) => isShown(id))
      .toSorted((left, right) => left.localeCompare(right, 'en', { numeric: true }))
      .map((id) => readFighter(id)),
  };
}

type Moment = ExplainAnswer['moments'][number];

function collectGroups(moments: ReadonlyArray<Moment>) {
  return moments.flatMap((moment) => (moment.kind === 'enemies-arrived' ? [moment.group] : []));
}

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
