import type { ContentDocument, Rules } from '@vers/rules';
import { collectPlaces } from './collect-places';
import { parseContent } from './parse-content';
import { playPlace } from './play-place';
import type { Failure, PublishedContent } from './types';

interface ContentPlay {
  // null for content that no fight can use
  readonly document: ContentDocument | null;
  readonly failures: ReadonlyArray<Failure>;
}

// What a release and a publish ask of content before players get it on these rules.
export function playContent(
  rules: Rules,
  published: PublishedContent,
  value: unknown,
): ContentPlay {
  const parsed = parseContent(value, published);

  if (parsed.kind === 'invalid') {
    const failures = parsed.issues.map((issue) => ({
      where: null,
      reason: issue.path.length === 0 ? issue.message : `${issue.path.join('.')}: ${issue.message}`,
    }));

    return { document: null, failures };
  }

  const document = parsed.document;

  if (document.activities.length === 0) {
    const reason = 'The content has no activities, so there is no fight to start.';

    return { document, failures: [{ where: null, reason }] };
  }

  const failures = collectPlaces([document]).flatMap((where) => {
    const played = playPlace(rules, document, where);

    return played.kind === 'failed' ? [{ where, reason: played.reason }] : [];
  });

  return { document, failures };
}
