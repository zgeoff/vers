import { createServerFn } from '@tanstack/react-start';
import { productEventSchema } from '@vers/product-events';
import { runProductEventIngest } from './run-product-event-ingest';

export const sendProductEvent = createServerFn({ method: 'POST' })
  .validator((data: unknown) => productEventSchema.parse(data))
  .handler((ctx) => runProductEventIngest(ctx.data));
