import { getFormProps, getInputProps, useForm } from '@conform-to/react';
import type { SubmissionResult } from '@conform-to/react';
import { getZodConstraint, parseWithZod } from '@conform-to/zod/v4';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { Brand, Field, Heading, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { HoneypotInputs } from '../../lib/auth/honeypot-inputs';
import type { FormAction } from '../../lib/forms/types';
import { useFormSubmit } from '../../lib/forms/use-form-submit';
import { sendAnalyticsEvent } from '../../lib/send-analytics-event';
import { signup } from './signup';
import { SignupFormSchema } from './signup-form-schema';
import type { SignupReason } from './signup-search-schema';

interface SignupFormProps {
  readonly action?: FormAction;
  readonly honeypotValidFrom: string;
  readonly lastResult?: SubmissionResult;
  readonly reason?: SignupReason | undefined;
  readonly redirectTo?: string | undefined;
}

const reasonMessages: Readonly<Record<SignupReason, string>> = {
  'verification-lapsed':
    'Your verification lapsed after 10 minutes. Sign up again to get a new code.',
};

const pageInfo = css({ marginBottom: '8', textAlign: 'center' });

const formStyles = css({
  display: 'flex',
  flexDirection: 'column',
  marginBottom: '6',
  width: '96',
});

const submitButton = css({ marginBottom: '2' });

export function SignupForm(props: SignupFormProps) {
  const signupFn = useServerFn(signup);

  const submission = useFormSubmit(props.action ?? signupFn, props.lastResult, () => {
    sendAnalyticsEvent('signup-complete');
  });

  const [form, fields] = useForm({
    constraint: getZodConstraint(SignupFormSchema),
    id: 'signup-form',
    lastResult: submission.lastResult,
    onSubmit: submission.onSubmit,
    onValidate(context) {
      return parseWithZod(context.formData, { schema: SignupFormSchema });
    },
  });

  const { key: _emailKey, ...emailProps } = getInputProps(fields.email, { type: 'email' });

  return (
    <>
      <section className={pageInfo}>
        <Link to="/">
          <Brand size="xl" />
        </Link>
        <Heading level={2}>Create an account</Heading>
        <Text>Please enter your details to create an account</Text>
        {props.reason !== undefined && <Text>{reasonMessages[props.reason]}</Text>}
      </section>
      <form {...getFormProps(form)} className={formStyles} method="post">
        <HoneypotInputs validFrom={props.honeypotValidFrom} />
        {props.redirectTo !== undefined && (
          <input name="redirectTo" type="hidden" value={props.redirectTo} />
        )}
        <Field
          errors={fields.email.errors ?? []}
          inputProps={{
            ...emailProps,
            autoComplete: 'email',
            autoFocus: true,
            placeholder: 'your.email@example.com',
          }}
          labelProps={{ children: 'Email', htmlFor: emailProps.id }}
        />
        {form.errors !== undefined && <Text role="alert">{form.errors[0]}</Text>}
        <StatusButton
          className={submitButton}
          disabled={submission.isPending}
          status={submission.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
          type="submit"
          variant="primary"
          fullWidth
        >
          Signup
        </StatusButton>
      </form>
      <Text>Already have an account?</Text>
      <Link search={{ redirect: props.redirectTo }} to="/login">
        Login
      </Link>
    </>
  );
}
