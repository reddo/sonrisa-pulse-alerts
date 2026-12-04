import type { RequestHandler } from 'express';
import type { RuntimeEnv } from '@sonrisa/shared';

/**
 * Request duration logger middleware per Express TypeScript guidelines.
 * Disabled automatically in `NODE_ENV=test` unless an explicit logger is injected.
 */
export function createRequestLogger(
  runtimeEnv: RuntimeEnv,
  logger?: Pick<Console, 'info'>,
): RequestHandler {
  return (req, res, next) => {
    if (runtimeEnv.isTest() && !logger) {
      next();
      return;
    }

    const activeLogger = logger ?? console;
    const start = Date.now();

    res.on('finish', () => {
      const durationMs = Date.now() - start;
      activeLogger.info(
        `[@sonrisa/api] ${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs}ms`,
      );
    });

    next();
  };
}
