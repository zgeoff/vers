import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import type { AvatarMode } from '@vers/contract-avatar';
import { Field, Heading, StatusButton, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useState } from 'react';
import { buildActiveAvatarQueryOptions } from '../../lib/avatar/build-active-avatar-query-options';
import type { FormActionInput } from '../../lib/forms/types';
import { useFormSend } from '../../lib/forms/use-form-send';
import { sendAnalyticsEvent } from '../../lib/send-analytics-event';
import { avatarCreate } from './avatar-create';
import type { AvatarCreateResult } from './types';

const formStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  marginBottom: '6',
  width: '96',
});

const modeGroupStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  marginBottom: '3',
});

const modeOptionStyles = css({
  alignItems: 'center',
  display: 'flex',
  flexFlow: 'row nowrap',
  gap: '3',
});

const modeLabelStyles = css({
  color: 'text.primary',
  fontSize: 'md',
});

const modeWarningStyles = css({
  borderColor: 'border.danger',
  borderWidth: '[1px]',
  color: 'text.danger',
  fontSize: 'sm',
  padding: '3',
});

interface AvatarCreateFormProps {
  readonly action?: (input: FormActionInput) => Promise<AvatarCreateResult | undefined>;
}

export function AvatarCreateForm(props: AvatarCreateFormProps) {
  const avatarCreateFn = useServerFn(avatarCreate);
  const queryClient = useQueryClient();
  const [fieldErrors, setFieldErrors] = useState<AvatarCreateResult['fieldErrors']>({});
  const avatarCreateAction = props.action ?? avatarCreateFn;
  const formSend = useFormSend();
  const [mode, setMode] = useState<AvatarMode>('trade');

  const handleSubmit = async (form: HTMLFormElement) => {
    const formData = new FormData(form);

    setFieldErrors({});

    await formSend.send<AvatarCreateResult | undefined>(
      // a successful create ends in a redirect that useServerFn already navigated to, resolving
      // this call with no value
      () => avatarCreateAction({ data: formData }),
      (result) => {
        if (result === undefined) {
          sendAnalyticsEvent('avatar-created');

          // the create auto-selected the newcomer server-side; the cached roster still names the
          // previous avatar until it refetches
          void queryClient.invalidateQueries({
            queryKey: buildActiveAvatarQueryOptions().queryKey,
          });

          return;
        }

        setFieldErrors(result.fieldErrors);
      },
    );
  };

  return (
    <>
      <Heading level={1}>Create an Avatar</Heading>
      <form
        className={formStyles}
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit(event.currentTarget);
        }}
      >
        <Field
          errors={fieldErrors.name === undefined ? [] : [fieldErrors.name]}
          inputProps={{
            autoComplete: 'off',
            autoFocus: true,
            id: 'name',
            name: 'name',
            placeholder: 'Enter your name',
          }}
          labelProps={{ children: 'Name', htmlFor: 'name' }}
        />
        <div className={modeGroupStyles} role="radiogroup" aria-label="Economy mode">
          <label className={modeOptionStyles}>
            <input
              checked={mode === 'trade'}
              name="mode"
              onChange={() => {
                setMode('trade');
              }}
              type="radio"
              value="trade"
            />
            <span className={modeLabelStyles}>Trade</span>
          </label>
          <label className={modeOptionStyles}>
            <input
              checked={mode === 'self_found'}
              name="mode"
              onChange={() => {
                setMode('self_found');
              }}
              type="radio"
              value="self_found"
            />
            <span className={modeLabelStyles}>Self-Found</span>
          </label>
          {mode === 'self_found' && (
            <Text className={modeWarningStyles} role="alert">
              Self-Found is permanent. Nothing this avatar earns can ever be traded, gifted, or
              moved to another avatar. A player who never trades loses nothing by staying Trade.
            </Text>
          )}
          {fieldErrors.mode !== undefined && (
            <Text className={modeWarningStyles} role="alert">
              {fieldErrors.mode}
            </Text>
          )}
        </div>
        {formSend.formError !== null && <Text role="alert">{formSend.formError}</Text>}
        <StatusButton
          disabled={formSend.isPending}
          status={formSend.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
          type="submit"
          variant="primary"
          fullWidth
        >
          Create Avatar
        </StatusButton>
      </form>
    </>
  );
}
