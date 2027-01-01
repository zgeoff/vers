import { collectPlaces, playContent, playPlace } from '@vers/play/content-check';
import type { Place, PublishedContent } from '@vers/play/content-check';
import type { ContentDocument, RulesFile } from '@vers/rules';
import type { CheckAnswer, Estimate } from '@vers/workshop-contract';
import { buildFigures } from '../fights/build-figures';
import type { Sample } from '../types';
import { playSamples } from './play-samples';

interface ContentReport extends Pick<CheckAnswer, 'failures' | 'places'> {
  readonly document: ContentDocument | null;
}

type Samples = ReadonlyArray<Sample>;

export function runContentCheck(
  rules: RulesFile,
  published: PublishedContent,
  value: unknown,
): ContentReport {
  const live = published.live;
  const play = playContent(rules, published, value);
  const checked = play.document;
  const failures = play.failures.filter((failure) => failure.where === null);

  if (!checked) {
    return { failures, places: [], document: null };
  }

  const refused = new Map(play.failures.map((entry) => [JSON.stringify(entry.where), entry]));
  const own = new Set(collectPlaces([checked]).map((place) => JSON.stringify(place)));

  const places = collectPlaces([checked, live]).map((where) => {
    const key = JSON.stringify(where);
    const refusal = refused.get(key);
    let samples: Samples | null = null;

    if (refusal) {
      failures.push(refusal);
    } else if (own.has(key)) {
      const played = playSamples(rules, checked, where);

      if (played.kind === 'failed') {
        failures.push({ where, reason: played.reason });
      } else {
        samples = played.samples;
      }
    }

    return buildPlaceReport(where, playLive(rules, live, where), samples);
  });

  return {
    failures,
    places: places.toSorted(
      (left, right) => measureChange(right.wonChange) - measureChange(left.wonChange),
    ),
    document: checked,
  };
}

type PlaceReport = CheckAnswer['places'][number];

function buildPlaceReport(
  where: Place,
  live: Samples | null,
  checked: Samples | null,
): PlaceReport {
  return {
    where,
    live: live && buildFigures(live).first,
    checked: checked && buildFigures(checked).first,
    wonChange: live && checked && pickWonChange(buildFigures(live, checked)),
  };
}

function pickWonChange(both: ReturnType<typeof buildFigures>) {
  return both.changes.find((change) => change.figure === 'wonPercent')?.difference ?? null;
}

function playLive(rules: RulesFile, live: ContentDocument, where: Place): Samples | null {
  // live content passed every one on the rules it went live with, so a few show what new rules refuse
  const entries = playPlace(rules, live, where, 10);

  if (entries.kind !== 'played') {
    return null;
  }

  const played = playSamples(rules, live, where);

  return played.kind === 'played' ? played.samples : null;
}

function measureChange(change: Estimate | null) {
  return change === null || change.value === null ? -1 : Math.abs(change.value);
}
