import { isID } from './is-id';

export function formatStageID(nodeID: string, startNumber: number, stageNumber: number): string {
  if (
    !isID(nodeID) ||
    ![startNumber, stageNumber].every((value) => Number.isSafeInteger(value) && value >= 0)
  ) {
    throw new TypeError('Invalid stage ID');
  }

  return `${nodeID}:${startNumber}:${stageNumber}`;
}
