import { getFormProps, useForm } from '@conform-to/react';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { Brand, Heading, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { z } from 'zod';
import type { FormAction } from '../../lib/forms/types';
import { useFormSubmit } from '../../lib/forms/use-form-submit';
import { appSignIn } from './app-sign-in';
import type { appSignInSchema } from './app-sign-in-schema';

interface AppSignInFormProps {
  readonly action?: FormAction;
  readonly request: z.infer<typeof appSignInSchema>;
}

const pageInfo = css({ marginBottom: '4', textAlign: 'center' });
const infoText = css({ marginBottom: '6' });
const formError = css({ marginBottom: '4' });

export function AppSignInForm(props: AppSignInFormProps) {
  const appSignInFn = useServerFn(appSignIn);
  const submission = useFormSubmit(props.action ?? appSignInFn);

  const [form] = useForm({
    id: 'app-sign-in-form',
    lastResult: submission.lastResult,
    onSubmit: submission.onSubmit,
  });

  return (
    <>
      <section className={pageInfo}>
        <Link to="/">
          <Brand size="xl" />
        </Link>
        <Heading level={2}>Sign in to the desktop app?</Heading>
        <Text className={infoText}>
          You can be signed in to one place at a time, so this browser will be signed out.
        </Text>
        <Text>Only go on if you just opened the vers app on this computer.</Text>
      </section>

      {form.errors !== undefined && (
        <Text className={formError} role="alert">
          {form.errors[0]}
        </Text>
      )}

      <form {...getFormProps(form)} method="post">
        <input name="challenge" type="hidden" value={props.request.challenge} />
        <input name="redirectAddress" type="hidden" value={props.request.redirectAddress} />
        <input name="state" type="hidden" value={props.request.state} />
        <StatusButton
          disabled={submission.isPending}
          status={submission.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
          type="submit"
          variant="primary"
          fullWidth
        >
          Sign in to the app
        </StatusButton>
      </form>
      <Link to="/">Cancel</Link>
    </>
  );
}
