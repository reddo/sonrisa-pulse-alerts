export interface ApiErrorPayload {
  code?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  formErrors?: string[];
}

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly fieldErrors?: Record<string, string[] | undefined>;
  public readonly formErrors?: string[];

  constructor(options: {
    statusCode: number;
    code: string;
    message: string;
    fieldErrors?: Record<string, string[] | undefined>;
    formErrors?: string[];
  }) {
    super(options.message);
    this.name = 'ApiClientError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.fieldErrors = options.fieldErrors;
    this.formErrors = options.formErrors;
  }
}

/**
 * Centralized JSON HTTP client for `/api/v1/*` endpoints.
 * Automatically forwards session cookies (`credentials: 'include'`), sets JSON headers,
 * and throws a typed `ApiClientError` for non-2xx responses.
 */
export async function fetchApiJson<TResponse>(
  path: string,
  init?: RequestInit,
): Promise<TResponse> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    credentials: init?.credentials ?? 'include',
    headers,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const body = isJson ? ((await response.json()) as unknown) : undefined;

  if (!response.ok) {
    const errPayload = (body ?? {}) as ApiErrorPayload;
    throw new ApiClientError({
      statusCode: response.status,
      code: errPayload.code ?? `HTTP_${response.status}`,
      message: errPayload.error ?? `Request failed with status ${response.status}`,
      fieldErrors: errPayload.fieldErrors,
      formErrors: errPayload.formErrors,
    });
  }

  return body as TResponse;
}
