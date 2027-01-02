import { collectPlaces, playContent } from '@vers/play/content-check';
import type { Failure, PublishedContent } from '@vers/play/content-check';
import type { ContentDocument, RulesFile } from '@vers/rules';
import type { Sample } from '../types';
import { playSamples } from './play-samples';

interface CheckedPlay {
  // null for content that no fight can use
  readonly document: ContentDocument | null;
  readonly failures: ReadonlyArray<Failure>;

  // the fights of each place that passed, by the place as JSON
  readonly samples: ReadonlyMap<string, ReadonlyArray<Sample>>;
}

// Everything that decides whether the content may be published. It plays nothing of the live content.
export function playChecked(
  rules: RulesFile,
  published: PublishedContent,
  value: unknown,
): CheckedPlay {
  const play = playContent(rules, published, value);
  const document = play.document;
  const failures = play.failures.filter((failure) => failure.where === null);

  const samples = new Map<string, ReadonlyArray<Sample>>();

  if (!document) {
    return { document, failures, samples };
  }

  const refused = new Map(play.failures.map((entry) => [JSON.stringify(entry.where), entry]));

  for (const where of collectPlaces([document])) {
    const key = JSON.stringify(where);
    const refusal = refused.get(key);

    if (refusal) {
      failures.push(refusal);
      continue;
    }

    const played = playSamples(rules, document, where);

    if (played.kind === 'failed') {
      failures.push({ where, reason: played.reason });
    } else {
      samples.set(key, played.samples);
    }
  }

  return { document, failures, samples };
}
