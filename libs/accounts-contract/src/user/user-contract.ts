import { openapi } from '@orpc/openapi';
import { authedRoute, defineErrors, publicRoute } from '@vers/contract-base';
import * as z from 'zod';
import { NameSchema } from './name-schema';
import { PasswordSchema } from './password-schema';
import { UserDataSchema } from './user-data-schema';
import { UserEmailSchema } from './user-email-schema';
import { UsernameSchema } from './username-schema';

const CreateUserConflictDataSchema = z.object({ field: z.enum(['email', 'username']) });
const UpdateEmailConflictDataSchema = z.object({ field: z.literal('email') });
const UpdateUserConflictDataSchema = z.object({ field: z.literal('username') });

const VerifyPasswordOutputSchema = z.discriminatedUnion('success', [
  z.object({ passwordVersion: z.int(), success: z.literal(true), userID: z.string() }),
  z.object({ success: z.literal(false) }),
]);

export type VerifyPasswordOutput = z.infer<typeof VerifyPasswordOutputSchema>;

export const userContract = {
  changePassword: authedRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/users/me/password',
        summary: "Change the caller's password",
      }),
    )
    .input(z.object({ password: PasswordSchema, passwordVersion: z.int() }))
    .output(z.object({ updatedID: z.string() }))
    .errors(
      defineErrors({
        NOT_FOUND: { data: z.object({}), message: 'User not found' },
        PASSWORD_CHANGED: {
          data: z.object({}),
          message: 'The password changed after it was checked',
        },
      }),
    ),

  createPasswordResetToken: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/users/password-reset-token',
        summary: 'Mint a password-reset token for a user',
      }),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ resetToken: z.string() }))
    .errors(
      defineErrors({
        NOT_FOUND: { data: z.object({}), message: 'User not found' },
        PASSWORD_NOT_SET: {
          data: z.object({}),
          message: 'User has no password set',
        },
      }),
    ),

  createUser: publicRoute
    .meta(openapi({ method: 'POST', path: '/users', summary: 'Create a user' }))
    .input(
      z.object({
        email: UserEmailSchema,
        name: NameSchema,
        password: PasswordSchema,
        username: UsernameSchema,
      }),
    )
    .output(UserDataSchema.extend({ passwordVersion: z.int() }))
    .errors(
      defineErrors({
        CONFLICT: {
          data: CreateUserConflictDataSchema,
          message: 'A user with that email or username already exists',
        },
      }),
    ),

  getCurrentUser: authedRoute
    .meta(
      openapi({
        method: 'GET',
        path: '/users/me',
        summary: 'Get the currently authenticated user',
      }),
    )
    .input(z.object({}))
    .output(UserDataSchema),

  getUser: publicRoute
    .meta(openapi({ method: 'GET', path: '/users', summary: 'Look up a user by id or email' }))
    .input(z.object({ email: z.string().optional(), id: z.string().optional() }))
    .output(UserDataSchema.nullable()),

  resetPassword: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/users/password-reset',
        summary: 'Reset a password by token',
      }),
    )
    .input(
      z.object({
        id: z.string(),
        password: PasswordSchema,
        resetToken: z.string(),
      }),
    )
    .output(z.object({}))
    .errors(
      defineErrors({
        INVALID_RESET_TOKEN: {
          data: z.object({}),
          message: 'Invalid reset token',
        },
        NOT_FOUND: { data: z.object({}), message: 'User not found' },
        RESET_TOKEN_EXPIRED: {
          data: z.object({}),
          message: 'Reset token expired',
        },
      }),
    ),

  updateEmail: authedRoute
    .meta(
      openapi({ method: 'PATCH', path: '/users/me/email', summary: "Change the caller's email" }),
    )
    .input(z.object({ email: UserEmailSchema }))
    .output(z.object({ updatedID: z.string() }))
    .errors(
      defineErrors({
        CONFLICT: {
          data: UpdateEmailConflictDataSchema,
          message: 'A user with that email already exists',
        },
        NOT_FOUND: { data: z.object({}), message: 'User not found' },
      }),
    ),

  updateUser: authedRoute
    .meta(openapi({ method: 'PATCH', path: '/users/me', summary: "Update the caller's profile" }))
    .input(z.object({ name: NameSchema.optional(), username: UsernameSchema.optional() }))
    .output(z.object({ updatedID: z.string() }))
    .errors(
      defineErrors({
        CONFLICT: {
          data: UpdateUserConflictDataSchema,
          message: 'A user with that username already exists',
        },
        NOT_FOUND: { data: z.object({}), message: 'User not found' },
      }),
    ),

  verifyPassword: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/users/verify-password',
        summary: "Check a user's password",
      }),
    )
    .input(z.object({ email: z.string(), password: z.string() }))
    .output(VerifyPasswordOutputSchema),
};

export type UserContract = typeof userContract;
