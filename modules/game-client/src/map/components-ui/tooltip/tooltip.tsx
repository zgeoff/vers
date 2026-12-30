import * as React from 'react';
import { TooltipContent } from './tooltip-content';
import { TooltipHeader } from './tooltip-header';
import { withContext, withProvider } from './with-context';

interface TooltipProps {
  children: React.ReactNode;
  className?: string;
}

const TooltipRoot = React.forwardRef<HTMLDivElement, TooltipProps>(renderTooltipRoot);

TooltipRoot.displayName = 'TooltipRoot';

export const Tooltip = Object.assign(withProvider(TooltipRoot, 'root'), {
  Content: withContext(TooltipContent, 'content'),
  Header: withContext(TooltipHeader, 'header'),
});

function renderTooltipRoot(props: TooltipProps, ref: React.ForwardedRef<HTMLDivElement>) {
  const { children, className, ...restProps } = props;

  return (
    <div {...restProps} ref={ref} className={className} role="tooltip">
      {children}
    </div>
  );
}
