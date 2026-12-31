import { stringifyCanonical } from '@vers/canonical-json';
import type { Content } from '@vers/workshop-contract';

// Whether two contents play alike, whatever version each was pulled from.
export function hasSameContent(left: Content, right: Content): boolean {
  return left === right || toText(left) === toText(right);
}

function toText(content: Content) {
  return stringifyCanonical({ ...content, contentVersion: null });
}
