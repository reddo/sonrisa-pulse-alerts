import type { AuthenticatedUserSession } from '@sonrisa/shared';
import type { AuthenticatedServiceKey } from '../context.ts';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUserSession;
      serviceKey?: AuthenticatedServiceKey;
    }
  }
}
