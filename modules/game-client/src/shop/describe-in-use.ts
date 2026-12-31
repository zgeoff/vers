export function describeInUse(untilMs: number | null) {
  return untilMs === null
    ? 'In use. Take it off to sell it.'
    : `In use until ${new Date(untilMs).toISOString()}.`;
}
