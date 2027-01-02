// Takes the faults that the app reports, in place of the error tracker.
export function startReportSite() {
  const reports: Array<unknown> = [];

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const body = await request.arrayBuffer();

      // the SDK packs a long report
      const isPacked = request.headers.get('content-encoding') === 'gzip';
      const bytes = isPacked ? Bun.gunzipSync(body) : body;

      // the last line of a report holds the fault
      const lines = new TextDecoder().decode(bytes).trimEnd().split('\n');

      reports.push(JSON.parse(lines.at(-1) ?? 'null'));

      return Response.json({});
    },
  });

  return {
    dsn: `http://key@127.0.0.1:${server.port}/1`,
    reports,
    stop: () => server.stop(true),
  };
}
