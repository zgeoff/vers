import { Heading, Text } from '@vers/design-system';
import type { z } from 'zod';
import type { FormAction } from '../../lib/forms/types';
import { AppSignInForm } from './app-sign-in-form';
import { appSignInSchema } from './app-sign-in-schema';
import type { AppSignInSearchSchema } from './app-sign-in-search-schema';

interface AppSignInPanelProps {
  readonly action?: FormAction;
  readonly search: z.infer<typeof AppSignInSearchSchema>;
}

export function AppSignInPanel(props: AppSignInPanelProps) {
  const request = appSignInSchema.safeParse(props.search);

  if (!request.success) {
    return (
      <>
        <Heading level={2}>This link doesn&rsquo;t work</Heading>
        <Text>Go back to the vers app and sign in from there again.</Text>
      </>
    );
  }

  return (
    <AppSignInForm
      request={request.data}
      {...(props.action === undefined ? {} : { action: props.action })}
    />
  );
}
