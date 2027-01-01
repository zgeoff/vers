import { stackServiceNames } from './local/build-stack-env';

export const stackHealthEndpoints = [...stackServiceNames, 'web'] as const;
