import * as axiom from '@pulumi/axiom';
import * as pulumi from '@pulumi/pulumi';

const axiomProvider = new axiom.Provider('axiom', {
  apiToken: requireEnv('AXIOM_TOKEN'),
});

const tracesDataset = new axiom.Dataset(
  'vers-traces',
  {
    name: 'vers-traces',
    description: 'OTel traces from vers services and app-web',

    // the generic events kind the dataset was created with; kind is immutable, so changing it
    // forces a replacement that drops the stored traces. Only OTLP metrics ingest needs a
    // specific kind.
    kind: 'axiom:events:v1',
    useRetentionPeriod: false,
    retentionDays: 0,
  },
  { provider: axiomProvider, protect: true },
);

const logsDataset = new axiom.Dataset(
  'vers-logs',
  {
    name: 'vers-logs',
    description: 'LogTape logs from vers services and app-web (OTLP)',
    kind: 'axiom:events:v1',
    useRetentionPeriod: false,
    retentionDays: 0,
  },
  { provider: axiomProvider, protect: true },
);

const metricsDataset = new axiom.Dataset(
  'vers-metrics',
  {
    name: 'vers-metrics',
    description: 'OTel metrics from vers services (OTLP)',

    // an events dataset rejects OTLP metrics ingest, so this kind is functionally required
    kind: 'otel:metrics:v1',
    useRetentionPeriod: false,
    retentionDays: 0,
  },
  { provider: axiomProvider, protect: true },
);

// any change to a token's arguments regenerates its secret; the old value stays valid for the
// rotation grace period (48h by default), and the vault item plus the Fly secrets carrying the
// value must be updated inside that window
const ingestToken = new axiom.Token(
  'vers-production',
  {
    name: 'vers-production',
    datasetCapabilities: {
      '*': { ingests: ['create'] },
    },
  },
  { provider: axiomProvider, protect: true },
);

const mcpToken = new axiom.Token(
  'vers-mcp',
  {
    name: 'vers-mcp',
    datasetCapabilities: {
      '*': { queries: ['read'] },
    },
  },
  { provider: axiomProvider, protect: true },
);

const alarmsNotifier = new axiom.Notifier(
  'vers-alarms',
  {
    name: 'vers alarms (Discord)',
    properties: {
      discordWebhook: {
        discordWebhookUrl: pulumi.secret(requireEnv('DISCORD_ALARMS_WEBHOOK')),
      },
    },
  },
  { provider: axiomProvider },
);

const serverErrorsMonitor = new axiom.Monitor(
  'vers-5xx-responses',
  {
    name: 'vers 5xx responses',
    type: 'Threshold',
    description: 'Fires when any vers service or app-web returns 5xx responses.',
    aplQuery:
      "['vers-traces'] | where kind == 'server' and ['attributes.http.response.status_code'] >= 500 | summarize count() by bin(_time, 5m)",
    intervalMinutes: 5,
    rangeMinutes: 10,
    operator: 'AboveOrEqual',
    threshold: 1,
    triggerFromNRuns: 1,
    notifierIds: [alarmsNotifier.id],
  },
  { provider: axiomProvider },
);

const slowRequestsMonitor = new axiom.Monitor(
  'vers-slow-requests',
  {
    name: 'vers slow requests',
    type: 'Threshold',
    description:
      "Fires when a vers service or app-web server span other than a health probe completes after more than 30s. A span exports only once it ends, so a request that never finishes is the overdue-requests monitor's to catch.",

    // a health probe's latency says nothing about how long a player waits
    aplQuery:
      "['vers-traces'] | where kind == 'server' and duration > 30s and not (name endswith '/health') | summarize count() by bin(_time, 5m)",
    intervalMinutes: 5,
    rangeMinutes: 10,
    operator: 'AboveOrEqual',
    threshold: 1,
    triggerFromNRuns: 1,
    notifierIds: [alarmsNotifier.id],
  },
  { provider: axiomProvider },
);

const overdueRequestsMonitor = new axiom.Monitor(
  'vers-overdue-requests',
  {
    name: 'vers overdue requests',
    type: 'Threshold',
    description:
      'A vers service or app-web wrote a request-overdue line: a request was still open 30s after it arrived. A span exports only once it ends, so this line is the one signal for a request that never finishes.',
    aplQuery:
      "['vers-logs'] | where body == 'request overdue' | summarize count() by bin(_time, 5m)",
    intervalMinutes: 5,
    rangeMinutes: 10,
    operator: 'AboveOrEqual',
    threshold: 1,
    triggerFromNRuns: 1,
    notifierIds: [alarmsNotifier.id],
  },
  { provider: axiomProvider },
);

const gameApps = [
  { service: 'game', app: 'vers-service-game' },
  { service: 'features', app: 'vers-service-features' },
  { service: 'accounts', app: 'vers-service-accounts' },
  { service: 'keys', app: 'vers-service-game-keys' },
  { service: 'replay', app: 'vers-service-game-replay' },
];

// one monitor for each service, because a missing series fires no alert in a grouped one
const downMonitors = gameApps.map(
  (entry) =>
    new axiom.Monitor(
      `vers-${entry.service}-down`,
      {
        name: `vers ${entry.service} is down`,
        type: 'Threshold',
        description: `${entry.app} has not said that it is up for 10 minutes. Run \`fly status --app ${entry.app}\`, then \`fly logs --app ${entry.app}\`, and read why it stopped. The game answers for the replay service, so when both alerts fire, start with the game.`,
        mplQuery: `\`vers-metrics\`:\`vers.service.up\` | where service == "${entry.service}" | align to 5m using max | group using max`,
        intervalMinutes: 5,
        rangeMinutes: 5,
        operator: 'Below',
        threshold: 1,

        // two runs in a row, so that a slow start after a release fires nothing
        triggerFromNRuns: 2,
        triggerAfterNPositiveResults: 2,
        alertOnNoData: true,
        notifierIds: [alarmsNotifier.id],
      },
      { provider: axiomProvider },
    ),
);

const fileCopyMonitor = new axiom.Monitor(
  'vers-file-copy-age',
  {
    name: 'vers file copy is old',
    type: 'Threshold',
    description:
      'A service\'s file has had no copy off its machine for 5 minutes, so a lost disk would lose everything since. Follow "Copying has stopped" in docs/runbooks/server-files.md.',

    // Litestream copies each change within about two seconds, so 5 minutes means that it can't
    mplQuery:
      '`vers-metrics`:`vers.files.copy_age` | align to 5m using max | group by `file` using max',
    intervalMinutes: 5,
    rangeMinutes: 10,
    operator: 'Above',
    threshold: 300_000,
    triggerFromNRuns: 1,
    alertOnNoData: false,
    notifyByGroup: true,
    notifierIds: [alarmsNotifier.id],
  },
  { provider: axiomProvider },
);

const droppedEmailMonitor = new axiom.Monitor(
  'vers-dropped-email',
  {
    name: 'vers email dropped',
    type: 'Threshold',
    description:
      'The accounts service gave up on an email because its code had expired, so a player may be waiting for a code that never comes. Find the "email skipped past its deadline" line in vers-logs. Then read what accounts logged up to that deadline: a failed or slow send, or a restart.',

    // an email that runs out of tries goes to the error tracker instead
    aplQuery:
      "['vers-logs'] | where body == 'email skipped past its deadline' | summarize count() by bin(_time, 5m)",
    intervalMinutes: 5,
    rangeMinutes: 10,
    operator: 'AboveOrEqual',
    threshold: 1,
    triggerFromNRuns: 1,
    alertOnNoData: false,
    notifierIds: [alarmsNotifier.id],
  },
  { provider: axiomProvider },
);

// the provider normalizes state against the configured key set, so fields it manages or defaults
// (uid, owner, empty overrides, server timestamps) stay out; adding one shows a permanent
// phantom diff
const baselineDashboardDocument = {
  name: 'vers services — baseline',
  description:
    'Request rate, error rate, p95 latency per service, and error log stream. Baseline from #309.',
  charts: [
    {
      id: 'request-rate',
      name: 'Request rate by service',
      query: {
        apl: "['vers-traces'] | where kind == 'server' | summarize count() by ['service.name'], bin_auto(_time)",
      },
      type: 'TimeSeries',
    },
    {
      id: 'error-rate',
      name: '5xx responses by service',
      query: {
        apl: "['vers-traces'] | where kind == 'server' and ['attributes.http.response.status_code'] >= 500 | summarize count() by ['service.name'], bin_auto(_time)",
      },
      type: 'TimeSeries',
    },
    {
      id: 'p95-latency',
      name: 'p95 latency by service',
      query: {
        apl: "['vers-traces'] | where kind == 'server' | summarize percentile(duration, 95) by ['service.name'], bin_auto(_time)",
      },
      type: 'TimeSeries',
    },
    {
      id: 'error-logs',
      name: 'Error logs',
      query: {
        apl: "['vers-logs'] | where severity_number >= 17 | project _time, ['service.name'], body",
      },
      type: 'LogStream',
    },
  ],
  layout: [
    // oxlint-disable-next-line id-length -- Axiom's dashboard layout names its cell fields h, i and w
    { h: 8, i: 'request-rate', w: 6, x: 0, y: 0 },
    // oxlint-disable-next-line id-length -- Axiom's dashboard layout names its cell fields h, i and w
    { h: 8, i: 'error-rate', w: 6, x: 6, y: 0 },
    // oxlint-disable-next-line id-length -- Axiom's dashboard layout names its cell fields h, i and w
    { h: 8, i: 'p95-latency', w: 6, x: 0, y: 8 },
    // oxlint-disable-next-line id-length -- Axiom's dashboard layout names its cell fields h, i and w
    { h: 8, i: 'error-logs', w: 6, x: 6, y: 8 },
  ],
  refreshTime: 60,
  schemaVersion: 2,
  timeWindowStart: 'qr-now-24h',
  timeWindowEnd: 'qr-now',
};

const baselineDashboard = new axiom.Dashboard(
  'vers-services-baseline',
  {
    uid: 'bc4755c1-41e7-44d5-9b94-1aa30ec423eb',
    dashboard: toSortedJSON(baselineDashboardDocument),
  },
  { provider: axiomProvider },
);

export const tracesDatasetName = tracesDataset.name;
export const logsDatasetName = logsDataset.name;
export const metricsDatasetName = metricsDataset.name;
export const ingestTokenName = ingestToken.name;
export const mcpTokenName = mcpToken.name;
export const alarmsNotifierName = alarmsNotifier.name;
export const downMonitorNames = downMonitors.map((monitor) => monitor.name);
export const serverErrorsMonitorName = serverErrorsMonitor.name;
export const slowRequestsMonitorName = slowRequestsMonitor.name;
export const overdueRequestsMonitorName = overdueRequestsMonitor.name;
export const fileCopyMonitorName = fileCopyMonitor.name;
export const droppedEmailMonitorName = droppedEmailMonitor.name;
export const baselineDashboardUID = baselineDashboard.uid;

// the provider stores the document re-marshalled by Go, which sorts object keys and HTML-escapes
// <, >, and & inside strings; serializing the same way keeps refresh previews empty
function toSortedJSON(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value))
    .replaceAll('<', String.raw`\u003c`)
    .replaceAll('>', String.raw`\u003e`)
    .replaceAll('&', String.raw`\u0026`);
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => sortKeysDeep(entry));
  }

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([left], [right]) => {
          if (left < right) {
            return -1;
          }

          return left > right ? 1 : 0;
        })
        .map(([key, entry]) => [key, sortKeysDeep(entry)]),
    );
  }

  return value;
}

function requireEnv(name: string): string {
  const value = process.env[name];

  if (value === undefined || value === '') {
    throw new Error(`missing required environment variable ${name}`);
  }

  return value;
}
