import type { Args } from 'gunshi';

export const QA_RESET_ARGS = {
  user: {
    description: 'account name; the address is <name>@qa.versidle.com',
    metavar: 'name',
    required: true,
    type: 'string',
  },
  all: {
    default: false,
    description: 'delete the account itself instead of resetting its progress',
    type: 'boolean',
  },
  origin: {
    description: 'origin of the web app that holds the account',
    metavar: 'url',
    required: true,
    type: 'string',
  },
  yes: {
    default: false,
    description: 'act on an origin and a database host that are not loopback addresses',
    type: 'boolean',
  },
} as const satisfies Args;
