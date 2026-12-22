import { useServerFn } from '@tanstack/react-start';
import { Field, Heading, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useState } from 'react';
import type { ComponentProps } from 'react';
import { StepUpChallengeForm } from '../../components/step-up-challenge-form';
import { STEP_UP_GONE_ERROR } from '../../lib/auth/constants';
import type { FormActionInput } from '../../lib/forms/types';
import { useFormSend } from '../../lib/forms/use-form-send';
import { changeEmail } from './change-email';
import type { ChangeEmailResult } from './types';

interface StepUpChallenge {
  readonly target: string;
  readonly transactionID: string;
}

const formStyles = css({ display: 'flex', flexDirection: 'column', gap: '4', width: '96' });

interface ChangeEmailFormProps {
  readonly action?: (input: FormActionInput) => Promise<ChangeEmailResult | undefined>;
  readonly verifyStepUpAction?: ComponentProps<typeof StepUpChallengeForm>['verifyAction'];
}

export function ChangeEmailForm(props: ChangeEmailFormProps) {
  const changeEmailFn = useServerFn(changeEmail);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<'email', string>>>({});
  const changeEmailAction = props.action ?? changeEmailFn;
  const formSend = useFormSend();
  const [pendingFormData, setPendingFormData] = useState<FormData | null>(null);
  const [stepUpChallenge, setStepUpChallenge] = useState<StepUpChallenge | null>(null);

  const handleSubmit = async (formData: FormData) => {
    setFieldErrors({});

    await formSend.send<ChangeEmailResult | undefined>(
      // a cleared step-up gate ends in a redirect to verify-otp that useServerFn already
      // navigated to, resolving this call with no value
      () => changeEmailAction({ data: formData }),
      (result) => {
        if (result === undefined) {
          return;
        }

        if (result.status === 'invalid-fields') {
          setFieldErrors(result.fieldErrors);

          return;
        }

        setPendingFormData(formData);
        setStepUpChallenge({ target: result.target, transactionID: result.transactionID });
      },
    );
  };

  if (stepUpChallenge !== null && pendingFormData !== null) {
    return (
      <StepUpChallengeForm
        action="ChangeEmail"
        target={stepUpChallenge.target}
        transactionID={stepUpChallenge.transactionID}
        verifyAction={props.verifyStepUpAction}
        onTransactionGone={() => {
          setStepUpChallenge(null);
          setPendingFormData(null);

          formSend.setFormError(STEP_UP_GONE_ERROR);
        }}
        onVerified={(token) => {
          const resubmission = new FormData();

          for (const [key, value] of pendingFormData.entries()) {
            resubmission.append(key, value);
          }

          resubmission.set('stepUpToken', token);

          setStepUpChallenge(null);
          setPendingFormData(null);
          void handleSubmit(resubmission);
        }}
      />
    );
  }

  return (
    <>
      <Heading level={2}>Change your email address</Heading>
      <Text>
        Enter your new email address below. A verification code will be sent there to confirm the
        change.
      </Text>
      <form
        className={formStyles}
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit(new FormData(event.currentTarget));
        }}
      >
        <Field
          errors={fieldErrors.email === undefined ? [] : [fieldErrors.email]}
          inputProps={{
            autoComplete: 'email',
            autoFocus: true,
            id: 'email',
            name: 'email',
            placeholder: 'your.new.email@example.com',
            type: 'email',
          }}
          labelProps={{ children: 'New email address', htmlFor: 'email' }}
        />
        {formSend.formError !== null && <Text role="alert">{formSend.formError}</Text>}
        <StatusButton
          disabled={formSend.isPending}
          status={formSend.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
          type="submit"
          variant="primary"
          fullWidth
        >
          Change email
        </StatusButton>
      </form>
    </>
  );
}
