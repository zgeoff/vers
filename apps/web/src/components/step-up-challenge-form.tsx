import { useServerFn } from '@tanstack/react-start';
import type { SecureAction } from '@vers/contract-session';
import { OTPField, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { verifyStepUp } from '../lib/auth/verify-step-up';
import { useFormSend } from '../lib/forms/use-form-send';

interface VerifyStepUpInput {
  readonly data: {
    readonly action: SecureAction;
    readonly code: string;
    readonly target: string;
    readonly transactionID: string;
  };
}

type VerifyStepUpOutcome =
  | { readonly attemptsRemaining: number; readonly status: 'invalid-code' }
  | { readonly status: 'verified'; readonly token: string }
  | undefined;

interface StepUpChallengeFormProps {
  readonly action: SecureAction;
  readonly onVerified: (token: string) => void;
  readonly target: string;
  readonly transactionID: string;
  readonly verifyAction?: ((input: VerifyStepUpInput) => Promise<VerifyStepUpOutcome>) | undefined;
}

const formStyles = css({ display: 'flex', flexDirection: 'column', gap: '4' });

export function StepUpChallengeForm(props: StepUpChallengeFormProps) {
  const verifyStepUpFn = useServerFn(verifyStepUp);
  const verifyAction = props.verifyAction ?? verifyStepUpFn;
  const formSend = useFormSend();

  const handleSubmit = async (form: HTMLFormElement) => {
    const rawCode = new FormData(form).get('code');

    const code = typeof rawCode === 'string' ? rawCode : '';

    await formSend.send<VerifyStepUpOutcome>(
      () =>
        verifyAction({
          data: {
            action: props.action,
            code,
            target: props.target,
            transactionID: props.transactionID,
          },
        }),
      (result) => {
        if (result === undefined) {
          return;
        }

        if (result.status === 'invalid-code') {
          const message =
            result.attemptsRemaining > 0
              ? `Invalid code. ${result.attemptsRemaining} attempt(s) remaining.`
              : 'Invalid code. Please start over.';

          formSend.setFormError(message);

          return;
        }

        props.onVerified(result.token);
      },
    );
  };

  return (
    <form
      className={formStyles}
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit(event.currentTarget);
      }}
    >
      <Text>Enter the six digit code from your authenticator app to continue.</Text>
      <OTPField
        errors={formSend.formError === null ? [] : [formSend.formError]}
        inputProps={{
          autoComplete: 'one-time-code',
          autoFocus: true,
          id: 'step-up-code',
          mode: 'numeric',
          name: 'code',
        }}
      />
      <StatusButton
        disabled={formSend.isPending}
        status={formSend.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
        type="submit"
        variant="primary"
        fullWidth
      >
        Verify
      </StatusButton>
    </form>
  );
}
