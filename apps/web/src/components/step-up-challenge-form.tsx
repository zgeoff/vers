import { useServerFn } from '@tanstack/react-start';
import type { SecureAction } from '@vers/contract-session';
import { OTPField, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { NEW_CODE_HINT, STEP_UP_GONE_ERROR, USED_CODE_ERROR } from '../lib/auth/constants';
import type { VerifyStepUpInput, VerifyStepUpResult } from '../lib/auth/types';
import { verifyStepUp } from '../lib/auth/verify-step-up';
import { useFormSend } from '../lib/forms/use-form-send';

interface VerifyStepUpCall {
  readonly data: VerifyStepUpInput;
}

interface StepUpChallengeFormProps {
  readonly action: SecureAction;
  readonly onTransactionGone: (message: string) => void;
  readonly onVerified: (token: string) => void;
  readonly target: string;
  readonly transactionID: string;
  readonly verifyAction?:
    | ((input: VerifyStepUpCall) => Promise<VerifyStepUpResult | undefined>)
    | undefined;
}

const formStyles = css({ display: 'flex', flexDirection: 'column', gap: '4' });

export function StepUpChallengeForm(props: StepUpChallengeFormProps) {
  const verifyStepUpFn = useServerFn(verifyStepUp);
  const verifyAction = props.verifyAction ?? verifyStepUpFn;
  const formSend = useFormSend();

  const handleSubmit = async (form: HTMLFormElement) => {
    const rawCode = new FormData(form).get('code');

    const code = typeof rawCode === 'string' ? rawCode : '';

    await formSend.send<VerifyStepUpResult | undefined>(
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

        if (result.status === 'transaction-gone') {
          props.onTransactionGone(STEP_UP_GONE_ERROR);

          return;
        }

        if (result.status === 'invalid-code' || result.status === 'code-already-used') {
          const isUsed = result.status === 'code-already-used';

          // the last attempt deletes the transaction, so no later code can pass this challenge
          if (result.attemptsRemaining === 0) {
            const reason = isUsed ? USED_CODE_ERROR : 'Invalid code.';

            props.onTransactionGone(`${reason} Please start again.`);

            return;
          }

          const reason = isUsed ? `${USED_CODE_ERROR} ${NEW_CODE_HINT}` : 'Invalid code.';

          formSend.setFormError(`${reason} ${result.attemptsRemaining} attempt(s) remaining.`);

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
