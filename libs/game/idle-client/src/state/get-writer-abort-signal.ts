import { useIdleStore } from './use-idle-store';

export function getWriterAbortSignal(): AbortSignal {
  return useIdleStore.getState().writerAbortController.signal;
}
