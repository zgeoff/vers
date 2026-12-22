import { css, cx } from '@vers/styled-system/css';
import { ignoreRejection, toSettledResult } from '@zgeoff/std';
import * as React from 'react';
import { Icon } from '../icon/icon';
import { Text } from '../text/text';

const container = css({
  alignItems: 'center',
  backgroundColor: 'bg.panel',
  display: 'flex',
  paddingLeft: '4',
  paddingRight: '7',
  paddingY: '2',
  position: 'relative',
});

const pre = css({
  overflowX: 'scroll',
  scrollbarWidth: '[none]',
});

const code = css({
  backgroundColor: 'transparent',
  border: 'none',
  color: 'text.primary',
  fontFamily: 'mono',
});

const copyButton = css({
  _hover: {
    color: 'text.primary',
    cursor: '[pointer]',
  },
  color: 'text.muted',
  height: 'full',
  position: 'absolute',
  right: '1',
  top: '[0px]',
});

const copyFailure = css({ color: 'text.danger', fontSize: 'sm' });

export function SingleLineCode(props: React.HTMLAttributes<HTMLElement>) {
  const { className, ...rest } = props;
  const codeRef = React.useRef<HTMLElement>(null);
  const latestCopy = React.useRef(0);
  const [copyFailed, setCopyFailed] = React.useState(false);

  const copyCode = async () => {
    latestCopy.current += 1;

    const copy = latestCopy.current;

    setCopyFailed(false);

    const write = await toSettledResult(writeCode());

    if (write.status === 'rejected' && copy === latestCopy.current) {
      setCopyFailed(true);
    }
  };

  // async, so a browser with no clipboard API rejects here too, where the failure is read
  const writeCode = async () => {
    await navigator.clipboard.writeText(codeRef.current?.textContent ?? '');
  };

  const handleCopyToClipboard = () => {
    ignoreRejection(copyCode(), 'copyCode shows a failed copy');
  };

  return (
    <>
      <div className={cx(container, className)}>
        <pre className={pre}>
          <code ref={codeRef} className={code} {...rest} />
        </pre>
        <Icon.Clipboard className={copyButton} onClick={handleCopyToClipboard} />
      </div>
      {copyFailed && (
        <Text className={copyFailure} role="alert">
          Couldn’t copy the code. Select it and copy it yourself.
        </Text>
      )}
    </>
  );
}
