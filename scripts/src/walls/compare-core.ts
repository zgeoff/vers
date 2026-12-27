import { isRecord } from '@zgeoff/std';
import { buildEffectManifest, rulesManifest } from './build-effect-manifest';
import type { CoreChange, CoreLine, EffectRegistration } from './types';

interface Snapshot {
  core: Array<string>;
  offline: unknown;
  types: Record<string, string>;
  old: Array<string>;
  outside: Array<string>;
  carried: Array<string>;
}

interface EnforcementChange {
  was: string;
  is: string;
}

export const enforcementPath =
  /^(?:\.oxlintrc|\.github\/(?:ci\.yml|workflows\/)|package\.json$|scripts\/src\/(?:walls|versions|lint|bin\/(?:walls|versions)))/u;

interface Changes {
  registration?: { was: EffectRegistration | null; now: EffectRegistration | null };
  changed: Array<string>;
  added: Array<string>;
  enforcement?: Record<string, EnforcementChange>;
}

export function compareCore(was: Snapshot, now: Snapshot, changes: Changes): CoreChange {
  const added = changes.added;
  const core = [...was.core, ...now.core];
  const generated = changes.registration && matchesRegistration(changes.registration);

  const files = changes.changed.filter(
    (path) =>
      !(generated === true && path === rulesManifest) &&
      !/(?:\.test\.tsx?|\.spec\.tsx?|\.md|\.generated\.ts)$/u.test(path),
  );

  const lines: Array<CoreLine> = [];

  for (const path of files) {
    if (!enforcementPath.test(path)) {
      continue;
    }

    const change = changes.enforcement?.[path];
    const before = change ? readEnforcement(path, change.was) : ['previous rule'];
    const after = change ? readEnforcement(path, change.is) : [];

    const removed = before.filter(
      (line) =>
        !after.includes(line) &&
        !(path.startsWith('.oxlintrc') && after.includes(line.replace(/,"warn"\]$/u, ',"error"]'))),
    );

    const additions = after.filter((line) => !before.includes(line));

    if (change && removed.length === 0 && additions.length === 0) {
      continue;
    }

    const exception = additions.some((line) =>
      /\/(?:allow|ignore|ignorePatterns|exemptNames)\/|continue-on-error:\s*true|^if:\s*(?!true$)|"(?:off|warn)"\]$/u.test(
        line,
      ),
    );

    lines.push({
      path,
      was: added.includes(path) ? null : 'previous rule',
      is: change?.is === '' ? null : 'review enforcement',
      asks: (removed.length > 0 || exception) && !added.includes(path) ? 'owner' : 'overseer',
    });
  }

  for (const path of new Set([...Object.keys(was.types), ...Object.keys(now.types)])) {
    const before = was.types[path] ?? null;
    const after = now.types[path] ?? null;

    if (before === after) {
      continue;
    }

    const owner =
      before === null &&
      (/\/(?:FightEvent|Move|Term)\[.*\](?:\.kind)?$/u.test(path) ||
        /\/(?:Item|Affix|GameParts)\./u.test(path));

    lines.push({
      path,
      was: before,
      is: after,
      asks: owner || path.endsWith('/KEEPS_AVATARS') ? 'owner' : 'overseer',
    });
  }

  for (const key of ['offline', 'core', 'outside', 'old', 'carried'] as const) {
    const before = JSON.stringify(was[key]);
    const after = JSON.stringify(now[key]);

    if (before !== after) {
      lines.push({
        path: key,
        was: before,
        is: after,
        asks: key === 'offline' ? 'owner' : 'overseer',
      });
    }
  }

  if (was.core.length > 0 && now.old.some((path) => !was.old.includes(path))) {
    throw new Error('The old list can only shrink');
  }

  const isCore = (path: string) => core.some((folder) => path.startsWith(`${folder}/`));

  if (
    generated !== false &&
    lines.length === 0 &&
    !files.some(
      (path) =>
        isCore(path) ||
        path === 'walls.json' ||
        (enforcementPath.test(path) && path !== 'package.json'),
    )
  ) {
    return { kind: 'not-core' };
  }

  const newFeatureFiles = added.filter(
    (path) =>
      !isCore(path) &&
      /^(?:modules\/(?:solo|online|simulation)\/[^/]+\/|apps\/web\/src\/features\/[^/]+\/)/u.test(
        path,
      ),
  );

  return { kind: 'core', lines, newFeatureFiles };
}

function matchesRegistration(change: NonNullable<Changes['registration']>) {
  const before = change.was;
  const after = change.now;

  if (!before || !after) {
    return false;
  }

  const removed = before.names.filter((name) => !after.names.includes(name));
  const added = after.names.filter((name) => !before.names.includes(name));

  if (removed.length === 0 && added.length === 0) {
    return false;
  }

  const remaining = buildEffectManifest(before.manifest, [], before.names);

  return (
    remaining !== null &&
    remaining === buildEffectManifest(after.manifest, [], after.names) &&
    buildEffectManifest(before.manifest, added, removed) === after.manifest
  );
}

function readEnforcement(path: string, source: string): Array<string> {
  if (!source) {
    return [];
  }

  if (path === 'package.json') {
    const settings: unknown = JSON.parse(source);

    if (
      typeof settings === 'object' &&
      settings !== null &&
      'scripts' in settings &&
      typeof settings.scripts === 'object' &&
      settings.scripts !== null
    ) {
      return Object.entries(settings.scripts)
        .filter(([key]) => /^(?:walls|lint|test|typecheck|boundaries)(?::|$)/u.test(key))
        .map(([name, command]) => JSON.stringify([name, command]));
    }

    return [];
  }

  if (path.startsWith('.oxlintrc')) {
    const config: unknown = Bun.JSONC.parse(source);

    return listRules(config, '');
  }

  const workflow: unknown = path.startsWith('.github/workflows/') ? Bun.YAML.parse(source) : null;

  const body = isRecord(workflow)
    ? Bun.YAML.stringify({ ...workflow, name: undefined, on: undefined }, null, 2)
    : source;

  const lines = body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('//'));

  if (!path.startsWith('.github/')) {
    return lines;
  }

  const checks = lines.filter((line) =>
    /walls|lint|checks|boundaries|typecheck|versions|continue-on-error|^if:/u.test(line),
  );

  if (!isRecord(workflow) || !('on' in workflow)) {
    return checks;
  }

  const triggers = workflow['on'];

  const events: Array<[unknown, unknown]> = isRecord(triggers)
    ? Object.entries(triggers)
    : [triggers].flat().map((event) => [event, null]);

  for (const [event, options] of events) {
    checks.push(JSON.stringify([event, options ?? {}], sortTriggerKeys));
  }

  return checks;
}

function listRules(value: unknown, path: string): Array<string> {
  if (value === null || typeof value !== 'object') {
    return [JSON.stringify([path, value])];
  }

  return Object.entries(value).flatMap(([key, entry]) => listRules(entry, `${path}/${key}`));
}

function sortTriggerKeys(_key: string, value: unknown): unknown {
  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.keys(value)
      .toSorted()
      .map((key) => [key, value[key]]),
  );
}
