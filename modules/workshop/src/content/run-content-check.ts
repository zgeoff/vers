import { collectPlaces, playPlace } from '@vers/play/content-check';
import type { Place, PublishedContent } from '@vers/play/content-check';
import type { ContentDocument, RulesFile } from '@vers/rules';
import type { CheckAnswer, Estimate } from '@vers/workshop-contract';
import { buildFigures } from '../fights/build-figures';
import type { Sample } from '../types';
import { playChecked } from './play-checked';
import { playSamples } from './play-samples';

type ContentReport = Pick<CheckAnswer, 'failures' | 'places'>;

// What a publish asks of the content, beside how the live content plays in the same places.
export function runContentCheck(
  rules: RulesFile,
  published: PublishedContent,
  value: unknown,
): ContentReport {
  const live = published.live;
  const checked = playChecked(rules, published, value);

  if (!checked.document) {
    return { failures: [...checked.failures], places: [] };
  }

  const places = collectPlaces([checked.document, live]).map((where) =>
    buildPlaceReport(
      where,
      playLive(rules, live, where),
      checked.samples.get(JSON.stringify(where)) ?? null,
    ),
  );

  return {
    failures: [...checked.failures],
    places: places.toSorted(
      (left, right) => measureChange(right.wonChange) - measureChange(left.wonChange),
    ),
  };
}

type PlaceReport = CheckAnswer['places'][number];

type Samples = ReadonlyArray<Sample>;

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
