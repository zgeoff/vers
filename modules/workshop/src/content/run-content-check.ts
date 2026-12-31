import type { ContentDocument, Rules } from '@vers/rules';
import type { CheckAnswer, Estimate } from '@vers/workshop-contract';
import { buildFigures } from '../fights/build-figures';
import { parseContent } from '../input/parse-content';
import type { Failure, Place, PublishedContent } from '../types';
import { playPlace } from './play-place';
import type { PlacePlay } from './play-place';

interface ContentReport extends Pick<CheckAnswer, 'failures' | 'places'> {
  readonly document: ContentDocument | null;
}

export function runContentCheck(rules: Rules, published: PublishedContent, value: unknown) {
  const live = published.live;
  const parsed = parseContent(value, published);

  if (parsed.kind === 'invalid') {
    const failures = parsed.issues.map((issue) => ({
      where: null,
      reason: issue.path.length === 0 ? issue.message : `${issue.path.join('.')}: ${issue.message}`,
    }));

    return { failures, places: [], document: null } satisfies ContentReport;
  }

  const checked = parsed.document;

  const failures: Array<Failure> =
    checked.activities.length === 0
      ? [{ where: null, reason: 'The content has no activities, so there is no fight to start.' }]
      : [];

  const places = collectPlaces([checked, live]).map((where) => {
    const played = playPlace(rules, checked, where);

    if (played.kind === 'failed') {
      failures.push({ where, reason: played.reason });
    }

    // live content passed every one on the rules it went live with, so a few show what new rules refuse
    const current = playPlace(rules, live, where, { entryFights: 10 });

    return buildPlaceReport(where, current, played);
  });

  return {
    failures,
    places: places.toSorted(
      (left, right) => measureChange(right.wonChange) - measureChange(left.wonChange),
    ),
    document: checked,
  } satisfies ContentReport;
}

const DIFFICULTIES = [1, 100] as const;

function collectPlaces(contents: ReadonlyArray<ContentDocument>): Array<Place> {
  const places = new Map<string, Place>();

  for (const content of contents) {
    for (const activity of content.activities) {
      for (const pool of content.encounter.pools) {
        for (const difficulty of DIFFICULTIES) {
          const place = { activity: activity.id, pool: pool.id, difficulty };

          places.set(JSON.stringify(place), place);
        }
      }
    }
  }

  return [...places.values()];
}

type PlaceReport = CheckAnswer['places'][number];

function buildPlaceReport(where: Place, live: PlacePlay, checked: PlacePlay): PlaceReport {
  const wonChange =
    live.kind === 'played' && checked.kind === 'played'
      ? pickWonChange(buildFigures(live.samples, checked.samples))
      : null;

  return {
    where,
    live: live.kind === 'played' ? buildFigures(live.samples).first : null,
    checked: checked.kind === 'played' ? buildFigures(checked.samples).first : null,
    wonChange,
  };
}

function pickWonChange(both: ReturnType<typeof buildFigures>) {
  return both.changes.find((change) => change.figure === 'wonPercent')?.difference ?? null;
}

function measureChange(change: Estimate | null) {
  return change === null || change.value === null ? -1 : Math.abs(change.value);
}
