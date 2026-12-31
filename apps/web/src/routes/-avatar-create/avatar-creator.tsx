import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AvatarCreateForm } from '@vers/game-client/avatars';
import { useState } from 'react';
import { buildActiveAvatarQueryOptions } from '../../lib/avatar/build-active-avatar-query-options';
import type { FormActionInput } from '../../lib/forms/types';
import { useFormSend } from '../../lib/forms/use-form-send';
import { sendAnalyticsEvent } from '../../lib/send-analytics-event';
import { avatarCreate } from './avatar-create';
import type { AvatarCreateResult } from './types';

interface AvatarCreatorProps {
  readonly action?: (input: FormActionInput) => Promise<AvatarCreateResult | undefined>;
}

export function AvatarCreator(props: AvatarCreatorProps) {
  const avatarCreateFn = useServerFn(avatarCreate);
  const queryClient = useQueryClient();
  const [fieldErrors, setFieldErrors] = useState<AvatarCreateResult['fieldErrors']>({});
  const avatarCreateAction = props.action ?? avatarCreateFn;
  const formSend = useFormSend();

  return (
    <AvatarCreateForm
      errors={{
        ...(formSend.formError !== null && { form: formSend.formError }),
        ...(fieldErrors.mode !== undefined && { way: fieldErrors.mode }),
        ...(fieldErrors.name !== undefined && { name: fieldErrors.name }),
      }}
      isPending={formSend.isPending}
      onCreate={(avatar) => {
        const formData = new FormData();

        const mode = avatar.way === 'self-found' ? 'self_found' : 'trade';

        formData.set('name', avatar.name);
        formData.set('mode', mode);

        setFieldErrors({});

        formSend.send<AvatarCreateResult | undefined>(
          // a successful create ends in a redirect that useServerFn already navigated to, resolving
          // this call with no value
          () => avatarCreateAction({ data: formData }),
          (result) => {
            if (result === undefined) {
              sendAnalyticsEvent('avatar-created');

              // the create auto-selected the newcomer server-side; the cached roster still names the
              // previous avatar until it refetches
              queryClient.invalidateQueries({
                queryKey: buildActiveAvatarQueryOptions().queryKey,
              });

              return;
            }

            setFieldErrors(result.fieldErrors);
          },
        );
      }}
    />
  );
}
