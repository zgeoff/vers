export { makeForwarder } from './make-forwarder';

export function buildWebHealth(commit: string | null, startedAtMs: number) {
  return { ok: true, commit, service: 'web', release: commit ?? 'local', startedAtMs };
}
