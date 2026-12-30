import { expect, test } from 'bun:test';
import { buildContent } from '../test-utils/build-content';
import { isContentDocument } from './is-content-document';

test('it accepts a content document', () => {
  expect(isContentDocument(buildContent())).toBeTrue();
});

test('it refuses a document with a part missing', () => {
  const { drops: _, ...content } = buildContent();

  expect(isContentDocument(content)).toBeFalse();
});
