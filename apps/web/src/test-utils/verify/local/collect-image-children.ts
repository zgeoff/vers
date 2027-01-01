import type { StackChild } from './types';

interface ImageChildOptions {
  readonly dataDirectory: string;
  readonly environment: Readonly<Record<string, string | undefined>>;

  // the user and the group that own the data directory, so a service can write its file there
  readonly user: string;
}

interface ImageSource {
  readonly variable: string;
  readonly command: ReadonlyArray<string>;
}

// the bare server of each service: an image that keeps a file starts a copier by default, which
// needs a bucket
const imageSources = new Map<string, ImageSource>([
  ['accounts', { variable: 'IMAGE_VERS_SERVICE_ACCOUNTS', command: ['server'] }],
  ['keys', { variable: 'IMAGE_VERS_SERVICE_GAME_KEYS', command: ['server'] }],
  ['replay', { variable: 'IMAGE_VERS_SERVICE_GAME_REPLAY', command: ['server'] }],
  ['game', { variable: 'IMAGE_VERS_SERVICE_GAME', command: ['server'] }],
  ['features', { variable: 'IMAGE_VERS_SERVICE_FEATURES', command: ['server'] }],
  ['web', { variable: 'IMAGE_VERS_APP_WEB', command: [] }],
]);

export function collectImageChildren(
  children: ReadonlyArray<StackChild>,
  options: ImageChildOptions,
): ReadonlyArray<StackChild> {
  return children.map((child) => {
    const source = imageSources.get(child.name);

    return source === undefined ? child : buildImageChild(child, source, options);
  });
}

function buildImageChild(
  child: StackChild,
  source: ImageSource,
  options: ImageChildOptions,
): StackChild {
  const image = options.environment[source.variable];

  if (image === undefined) {
    throw new Error(`${source.variable} must name the image of ${child.name}`);
  }

  const run = ['docker', 'run', '--rm', '--init', '--network', 'host', '--user', options.user];
  const volume = ['--volume', `${options.dataDirectory}:${options.dataDirectory}`];

  // a name alone takes the value from the docker command's own environment, so no key is in the
  // process list
  const names = Object.keys(child.env).flatMap((name) => ['--env', name]);

  return {
    name: child.name,
    command: [...run, ...volume, ...names, image, ...source.command],
    env: child.env,
    healthURL: child.healthURL,
  };
}
