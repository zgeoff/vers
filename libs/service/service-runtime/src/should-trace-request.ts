// Fly probes /health every 15s on every machine, so its spans would bury the requests worth reading
const UNTRACED_PATHS = new Set(['/health']);

export function shouldTraceRequest(request: Request): boolean {
  return !UNTRACED_PATHS.has(new URL(request.url).pathname);
}
