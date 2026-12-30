import { formatID } from '../format-id';
import { deriveKey } from './derive-key';

export function deriveNodeKey(root: Uint8Array, avatarID: string, nodeID: string): Uint8Array {
  return deriveKey(root, `vers/node-key/v1|${formatID(avatarID)}|${formatID(nodeID)}`);
}
