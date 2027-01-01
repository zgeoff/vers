import type { ErrorComponentProps } from '@tanstack/react-router';
import { useRouter } from '@tanstack/react-router';
import { Button, Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useEffect } from 'react';

export function RootErrorScreen(props: ErrorComponentProps) {
  const reportFault = useRouter().options.context.reportFault;

  useEffect(() => {
    reportFault(props.error);
  }, [props.error, reportFault]);

  const handleRetryClick = () => {
    props.reset();
  };

  return (
    <div
      className={css({
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        gap: '4',
        justifyContent: 'center',
        minHeight: '[100vh]',
      })}
    >
      <Heading level={1}>Something went wrong</Heading>
      <Text>An unexpected error interrupted this page.</Text>
      <Button onClick={handleRetryClick}>Try again</Button>
    </div>
  );
}
