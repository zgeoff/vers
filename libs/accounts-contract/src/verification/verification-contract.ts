import { openapi } from '@orpc/openapi';
import { defineErrors, publicRoute } from '@vers/contract-base';
import * as z from 'zod';
import { VerificationDataSchema } from './verification-data-schema';
import { VerificationTypeSchema } from './verification-type-schema';

export const verificationContract = {
  createVerification: publicRoute
    .meta(
      openapi({ method: 'POST', path: '/verifications', summary: 'Create a verification code' }),
    )
    .input(
      z.object({
        expiresAt: z.coerce.date<Date | string>().nullable().optional(),
        period: z.int().optional(),
        target: z.string(),
        type: VerificationTypeSchema,
      }),
    )
    .output(
      VerificationDataSchema.extend({ expiresAt: z.coerce.date().nullable(), otp: z.string() }),
    ),

  deleteVerification: publicRoute
    .meta(
      openapi({ method: 'DELETE', path: '/verifications/{id}', summary: 'Delete a verification' }),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ deletedID: z.string() }))
    .errors(
      defineErrors({
        NOT_FOUND: { data: z.object({}), message: 'Verification not found' },
      }),
    ),

  get2FAVerificationURI: publicRoute
    .meta(
      openapi({
        method: 'GET',
        path: '/verifications/2fa-uri',
        summary: 'Get the TOTP auth URI for a pending 2FA setup',
      }),
    )
    .input(z.object({ target: z.string() }))
    .output(z.object({ otpURI: z.string() }))
    .errors(
      defineErrors({
        NOT_FOUND: { data: z.object({}), message: 'No 2FA verification found for this target' },
      }),
    ),

  getVerification: publicRoute
    .meta(openapi({ method: 'GET', path: '/verifications', summary: 'Look up a verification' }))
    .input(z.object({ target: z.string(), type: VerificationTypeSchema }))
    .output(VerificationDataSchema.nullable()),

  updateVerification: publicRoute
    .meta(
      openapi({ method: 'PATCH', path: '/verifications/{id}', summary: 'Update a verification' }),
    )
    .input(z.object({ id: z.string(), type: VerificationTypeSchema.optional() }))
    .output(z.object({ updatedID: z.string() }))
    .errors(
      defineErrors({
        NOT_FOUND: { data: z.object({}), message: 'Verification not found' },
      }),
    ),

  verifyCode: publicRoute
    .meta(openapi({ method: 'POST', path: '/verifications/verify', summary: 'Verify a code' }))
    .input(z.object({ code: z.string(), target: z.string(), type: VerificationTypeSchema }))
    .output(VerificationDataSchema)
    .errors(
      defineErrors({
        CODE_ALREADY_USED: {
          data: z.object({}),
          message: 'Verification code has already been used',
        },
        CODE_EXPIRED: {
          data: z.object({}),
          message: 'Verification code has expired',
        },
        INVALID_CODE: {
          data: z.object({}),
          message: 'Invalid verification code',
        },
      }),
    ),
};

export type VerificationContract = typeof verificationContract;
