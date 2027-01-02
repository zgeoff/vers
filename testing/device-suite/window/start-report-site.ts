// Takes the faults that the app reports, in place of the error tracker.
export function startReportSite() {
  const reports: Array<string> = [];

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const body = await request.arrayBuffer();

      // the SDK packs a long report
      const isPacked = request.headers.get('content-encoding') === 'gzip';
      const bytes = isPacked ? Bun.gunzipSync(body) : body;

      reports.push(new TextDecoder().decode(bytes));

      return Response.json({});
    },
  });

  return {
    dsn: `http://key@127.0.0.1:${server.port}/1`,
    reports,
    stop: () => server.stop(true),
  };
}
