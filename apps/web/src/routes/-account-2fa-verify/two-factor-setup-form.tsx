import { useServerFn } from '@tanstack/react-start';
import { Heading, OTPField, SingleLineCode, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { FormActionInput } from '../../lib/forms/types';
import { useFormSend } from '../../lib/forms/use-form-send';
import type { TwoFactorSetupData } from './load-two-factor-setup';
import type { VerifyTwoFactorSetupResult } from './types';
import { verifyTwoFactorSetup } from './verify-two-factor-setup';

const sectionStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  marginBottom: '6',
});

const formStyles = css({ display: 'flex', flexDirection: 'column', gap: '4', width: '96' });
const qrCodeStyles = css({ height: '48', width: '48' });

type TwoFactorSetupFormProps = TwoFactorSetupData & {
  readonly action?: (input: FormActionInput) => Promise<VerifyTwoFactorSetupResult | undefined>;
};

export function TwoFactorSetupForm(props: TwoFactorSetupFormProps) {
  const verifyTwoFactorSetupFn = useServerFn(verifyTwoFactorSetup);
  const verifyAction = props.action ?? verifyTwoFactorSetupFn;
  const formSend = useFormSend();

  const handleSubmit = async (form: HTMLFormElement) => {
    const formData = new FormData(form);

    await formSend.send<VerifyTwoFactorSetupResult | undefined>(
      // a successful verify ends in a redirect that useServerFn already navigated to, resolving
      // this call with no value — there's no further UI to show
      () => verifyAction({ data: formData }),
      (result) => {
        if (result !== undefined) {
          formSend.setFormError(result.formError);
        }
      },
    );
  };

  return (
    <>
      <Heading level={2}>Enable two-factor authentication</Heading>
      <section className={sectionStyles}>
        <Text bold>Scan this QR code with your authenticator app.</Text>
        <Text>
          Once you enable 2FA, you will need to enter a code from your authenticator app every time
          you log in or perform a security-sensitive action. Do not lose access to your
          authenticator app, or you will lose access to your account.
        </Text>
        <img alt="QR code for 2FA setup" className={qrCodeStyles} src={props.qrCodeDataURL} />
      </section>
      <section className={sectionStyles}>
        <Text>
          If you cannot scan the QR code, add this account to your authenticator app manually using
          this code:
        </Text>
        <SingleLineCode>{props.otpURI}</SingleLineCode>
      </section>
      <form
        className={formStyles}
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit(event.currentTarget);
        }}
      >
        <Text>Enter the code from your authenticator app to finish enabling 2FA.</Text>
        <OTPField
          errors={formSend.formError === null ? [] : [formSend.formError]}
          inputProps={{
            autoComplete: 'one-time-code',
            autoFocus: true,
            id: 'code',
            mode: 'numeric',
            name: 'code',
          }}
        />
        <input name="target" type="hidden" value={props.target} />
        <StatusButton
          disabled={formSend.isPending}
          status={formSend.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
          type="submit"
          variant="primary"
          fullWidth
        >
          Enable 2FA
        </StatusButton>
      </form>
    </>
  );
}
