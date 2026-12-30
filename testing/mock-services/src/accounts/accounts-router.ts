import { emailRouter } from '../email/email-router';
import { sessionRouter } from '../session/session-router';
import { userRouter } from '../user/user-router';
import { verificationRouter } from '../verification/verification-router';

export const accountsRouter = {
  email: emailRouter,
  session: sessionRouter,
  user: userRouter,
  verification: verificationRouter,
};
