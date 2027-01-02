import { TroubleMessageSchema } from '../workers/trouble-message-schema';
import type { TroubleMessage } from '../workers/types';
import type { LinkPort } from './types';

// Tells the page why the worker at the other end can't play, and null once it can.
export function hearTrouble(
  port: LinkPort,
  onTrouble: (trouble: TroubleMessage['trouble']) => void,
): void {
  port.addEventListener('trouble', (event) => {
    if (event instanceof MessageEvent) {
      onTrouble(TroubleMessageSchema.parse(event.data).trouble);
    }
  });
}
