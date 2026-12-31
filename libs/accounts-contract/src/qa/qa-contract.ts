import { openapi } from '@orpc/openapi';
import { defineErrors, publicRoute } from '@vers/contract-base';
import * as z from 'zod';
import { NameSchema } from '../user/name-schema';
import { UsernameSchema } from '../user/username-schema';
import { QAEmailSchema } from './qa-email-schema';
import { QAUserDataSchema } from './qa-user-data-schema';

const ConflictDataSchema = z.object({ field: z.enum(['email', 'username']) });

const FORBIDDEN = {
  data: z.object({}),
  message: 'Only a service token with the QA seeding scope may touch a QA user',
};

export const qaContract = {
  createUser: publicRoute
    .meta(openapi({ method: 'POST', path: '/qa/users', summary: 'Create a QA user' }))
    .input(
      z.object({
        email: QAEmailSchema,
        name: NameSchema,
        password: z.string().min(1),
        twoFactor: z.boolean(),
        username: UsernameSchema,
      }),
    )
    .output(QAUserDataSchema)
    .errors(
      defineErrors({
        CONFLICT: {
          data: ConflictDataSchema,
          message: 'A user with that email or username already exists',
        },
        FORBIDDEN,
      }),
    ),

  getUser: publicRoute
    .meta(openapi({ method: 'GET', path: '/qa/users', summary: 'Look up a QA user by email' }))
    .input(z.object({ email: QAEmailSchema }))
    .output(z.object({ id: z.string() }).nullable())
    .errors(defineErrors({ FORBIDDEN })),

  hasUser: publicRoute
    .meta(
      openapi({
        method: 'GET',
        path: '/qa/users/{id}',
        summary: 'Tell whether an ID is a QA user',
      }),
    )
    .input(z.object({ id: z.string() }))
    .output(z.boolean())
    .errors(defineErrors({ FORBIDDEN })),

  removeUser: publicRoute
    .meta(
      openapi({
        method: 'DELETE',
        path: '/qa/users',
        summary: 'Delete a QA user with its sessions, verifications and step-ups',
      }),
    )
    .input(z.object({ email: QAEmailSchema }))
    .output(z.object({ removed: z.boolean() }))
    .errors(defineErrors({ FORBIDDEN })),
};

export type QAContract = typeof qaContract;
