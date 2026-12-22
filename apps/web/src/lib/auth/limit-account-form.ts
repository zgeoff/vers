import { createMiddleware } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { accountFormLimiter } from '../../server/account-form-limiter';

// A server function's URL is a generated id that names no route, so the function itself carries
// the strict budget. All account forms share one count per client address.
export const limitAccountForm = createMiddleware({ type: 'function' }).server(async (ctx) => {
  const answer = await accountFormLimiter(getRequest(), () => Promise.resolve(new Response()));

  if (!answer.ok) {
    throw answer;
  }

  return ctx.next();
});
