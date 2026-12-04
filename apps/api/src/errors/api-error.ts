import { z, type ZodError } from 'zod';

export type ApiValidationIssue = ZodError['issues'][number];

/**
 * Canonical API error code constants used across middleware, routes, and client responses.
 */
export const API_ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  INVALID_OAUTH_STATE: 'INVALID_OAUTH_STATE',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  ACCESS_NOT_PROVISIONED: 'ACCESS_NOT_PROVISIONED',
  DEV_BYPASS_DISABLED: 'DEV_BYPASS_DISABLED',
  GOOGLE_OAUTH_NOT_CONFIGURED: 'GOOGLE_OAUTH_NOT_CONFIGURED',
  WORKSPACE_ACCESS_DENIED: 'WORKSPACE_ACCESS_DENIED',
  SERVICE_TOKEN_NOT_ALLOWED_ON_USER_ROUTE: 'SERVICE_TOKEN_NOT_ALLOWED_ON_USER_ROUTE',
  USER_OAUTH_SESSION_NOT_ALLOWED: 'USER_OAUTH_SESSION_NOT_ALLOWED',
  MISSING_SERVICE_TOKEN: 'MISSING_SERVICE_TOKEN',
  INVALID_SERVICE_TOKEN_FORMAT: 'INVALID_SERVICE_TOKEN_FORMAT',
  INVALID_OR_REVOKED_SERVICE_TOKEN: 'INVALID_OR_REVOKED_SERVICE_TOKEN',
  INSUFFICIENT_SERVICE_KEY_SCOPE: 'INSUFFICIENT_SERVICE_KEY_SCOPE',
  WORKSPACE_SCOPE_MISMATCH: 'WORKSPACE_SCOPE_MISMATCH',
  FORBIDDEN: 'FORBIDDEN',
  FORBIDDEN_WORKSPACE_ADMIN_REQUIRED: 'FORBIDDEN_WORKSPACE_ADMIN_REQUIRED',
  FORBIDDEN_OPS_ADMIN_REQUIRED: 'FORBIDDEN_OPS_ADMIN_REQUIRED',
  FORBIDDEN_NOT_RULE_OWNER: 'FORBIDDEN_NOT_RULE_OWNER',
  INVALID_DESTINATIONS: 'INVALID_DESTINATIONS',
  INVALID_EMAIL_CONFIG: 'INVALID_EMAIL_CONFIG',
  INVALID_SLACK_CONFIG: 'INVALID_SLACK_CONFIG',
  NOT_FOUND: 'NOT_FOUND',
  ROUTE_NOT_FOUND: 'ROUTE_NOT_FOUND',
  RULE_NOT_FOUND: 'RULE_NOT_FOUND',
  SOURCE_NOT_FOUND: 'SOURCE_NOT_FOUND',
  TOPIC_NOT_FOUND: 'TOPIC_NOT_FOUND',
  CHANNEL_NOT_FOUND: 'CHANNEL_NOT_FOUND',
  MEMBER_NOT_FOUND: 'MEMBER_NOT_FOUND',
  SERVICE_KEY_NOT_FOUND: 'SERVICE_KEY_NOT_FOUND',
  DISPATCH_NOT_FOUND: 'DISPATCH_NOT_FOUND',
  CLICK_TOKEN_NOT_FOUND: 'CLICK_TOKEN_NOT_FOUND',
  MEMBER_ALREADY_PROVISIONED: 'MEMBER_ALREADY_PROVISIONED',
  DB_UNAVAILABLE: 'DB_UNAVAILABLE',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

export interface ApiErrorOptions {
  statusCode: number;
  code: ApiErrorCode | string;
  message: string;
  issues?: ApiValidationIssue[];
  metadata?: Record<string, unknown>;
  cause?: unknown;
}

/**
 * Structured HTTP/domain error thrown anywhere in Express routes, middleware, or services
 * and serialized consistently by `createApiErrorHandler`.
 */
export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly issues?: ApiValidationIssue[];
  public readonly metadata?: Record<string, unknown>;

  constructor(options: ApiErrorOptions) {
    super(
      options.message,
      options.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = 'ApiError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.issues = options.issues;
    this.metadata = options.metadata;
  }

  static badRequest(
    code: ApiErrorCode | string,
    message: string,
    issues?: ApiValidationIssue[],
  ): ApiError {
    return new ApiError({ statusCode: 400, code, message, issues });
  }

  static validation(
    zodOrIssues: ZodError | ApiValidationIssue[],
    code: ApiErrorCode = API_ERROR_CODES.VALIDATION_ERROR,
  ): ApiError {
    if (Array.isArray(zodOrIssues)) {
      return new ApiError({
        statusCode: 400,
        code,
        message: 'Request validation failed.',
        issues: zodOrIssues,
      });
    }

    const flattened = z.flattenError(zodOrIssues);
    return new ApiError({
      statusCode: 400,
      code,
      message: 'Request validation failed.',
      issues: zodOrIssues.issues,
      metadata: {
        formErrors: flattened.formErrors,
        fieldErrors: flattened.fieldErrors,
      },
      cause: zodOrIssues,
    });
  }

  static unauthorized(code: ApiErrorCode | string, message: string): ApiError {
    return new ApiError({ statusCode: 401, code, message });
  }

  static forbidden(
    code: ApiErrorCode | string,
    message: string,
    metadata?: Record<string, unknown>,
  ): ApiError {
    return new ApiError({ statusCode: 403, code, message, metadata });
  }

  static notFound(code: ApiErrorCode | string, message: string): ApiError {
    return new ApiError({ statusCode: 404, code, message });
  }

  static conflict(code: ApiErrorCode | string, message: string): ApiError {
    return new ApiError({ statusCode: 409, code, message });
  }

  static serviceUnavailable(code: ApiErrorCode | string, message: string): ApiError {
    return new ApiError({ statusCode: 503, code, message });
  }

  toResponseBody(): Record<string, unknown> {
    return {
      code: this.code,
      error: this.message,
      ...(this.issues ? { issues: this.issues } : {}),
      ...(this.metadata ?? {}),
    };
  }
}
