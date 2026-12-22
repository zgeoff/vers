import { useServerFn } from '@tanstack/react-start';
import { StatusButton, Text } from '@vers/design-system';
import { useState } from 'react';
import type { ComponentProps } from 'react';
import { StepUpChallengeForm } from '../../components/step-up-challenge-form';
import { STEP_UP_GONE_ERROR } from '../../lib/auth/constants';
import type { FormActionInput } from '../../lib/forms/types';
import { useFormSend } from '../../lib/forms/use-form-send';
import { disableTwoFactorAuth } from './disable-two-factor-auth';
import type { DisableTwoFactorAuthResult } from './types';

interface StepUpChallenge {
  readonly target: string;
  readonly transactionID: string;
}

interface DisableTwoFactorAuthFormProps {
  readonly action?: (input: FormActionInput) => Promise<DisableTwoFactorAuthResult | undefined>;
  readonly verifyStepUpAction?: ComponentProps<typeof StepUpChallengeForm>['verifyAction'];
}

export function DisableTwoFactorAuthForm(props: DisableTwoFactorAuthFormProps) {
  const disableTwoFactorAuthFn = useServerFn(disableTwoFactorAuth);
  const disableTwoFactorAuthAction = props.action ?? disableTwoFactorAuthFn;
  const formSend = useFormSend();
  const [stepUpChallenge, setStepUpChallenge] = useState<StepUpChallenge | null>(null);

  const handleSubmit = async (stepUpToken?: string) => {
    const formData = new FormData();

    if (stepUpToken !== undefined) {
      formData.set('stepUpToken', stepUpToken);
    }

    await formSend.send<DisableTwoFactorAuthResult | undefined>(
      // a cleared step-up gate followed by a successful disable ends in a redirect that
      // useServerFn already navigated to, resolving this call with no value
      () => disableTwoFactorAuthAction({ data: formData }),
      (result) => {
        if (result === undefined) {
          return;
        }

        if (result.status === 'error') {
          formSend.setFormError(result.formError);

          return;
        }

        setStepUpChallenge({ target: result.target, transactionID: result.transactionID });
      },
    );
  };

  if (stepUpChallenge !== null) {
    return (
      <StepUpChallengeForm
        action="TwoFactorAuthDisable"
        target={stepUpChallenge.target}
        transactionID={stepUpChallenge.transactionID}
        verifyAction={props.verifyStepUpAction}
        onTransactionGone={() => {
          setStepUpChallenge(null);

          formSend.setFormError(STEP_UP_GONE_ERROR);
        }}
        onVerified={(token) => {
          setStepUpChallenge(null);
          void handleSubmit(token);
        }}
      />
    );
  }

  return (
    <>
      <StatusButton
        disabled={formSend.isPending}
        onClick={() => void handleSubmit()}
        status={formSend.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
        type="button"
      >
        Disable 2FA
      </StatusButton>
      {formSend.formError !== null && <Text role="alert">{formSend.formError}</Text>}
    </>
  );
}
