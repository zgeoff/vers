// keyed by the ended run it succeeds, so a later recovery recognises a row a flow already minted
export function buildContinuationStartKey(endedActivityID: string): string {
  return `continue_${endedActivityID}`;
}
