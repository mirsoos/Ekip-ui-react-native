import { Code, ConnectError } from '@connectrpc/connect';
import { type ErrorLanguage, resolveGrpcErrorMessage } from './errorCodes';

export interface GrpcValidationItem {
  code: string;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface GrpcApiErrorInit {
  message: string;
  code: Code;
  errorCode: string | null;
  metadata: Record<string, unknown> | null;
  validationErrors: GrpcValidationItem[];
  isNetworkError: boolean;
  rawMessage: string;
  cause?: unknown;
}

export class GrpcApiError extends Error {
  readonly code: Code;
  readonly errorCode: string | null;
  readonly metadata: Record<string, unknown> | null;
  readonly validationErrors: GrpcValidationItem[];
  readonly isNetworkError: boolean;
  readonly isUnauthenticated: boolean;
  readonly rawMessage: string;

  constructor(init: GrpcApiErrorInit) {
    super(init.message);
    this.name = 'GrpcApiError';
    this.code = init.code;
    this.errorCode = init.errorCode;
    this.metadata = init.metadata;
    this.validationErrors = init.validationErrors;
    this.isNetworkError = init.isNetworkError;
    this.isUnauthenticated = init.code === Code.Unauthenticated;
    this.rawMessage = init.rawMessage;
    if (init.cause !== undefined) {
      this.cause = init.cause;
    }
  }
}

function parseJsonHeader(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    try {
      return JSON.parse(decodeURIComponent(raw));
    } catch {
      return null;
    }
  }
}

function parseJsonObject(raw: string | null): Record<string, unknown> | null {
  const parsed = parseJsonHeader(raw);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : null;
}

function parseValidationErrors(raw: string | null): GrpcValidationItem[] {
  const parsed = parseJsonHeader(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item): item is GrpcValidationItem =>
      Boolean(item) && typeof item === 'object' && typeof item.code === 'string' && typeof item.message === 'string'
  );
}

function isLikelyNetworkFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'AbortError' ||
    err.name === 'TimeoutError' ||
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('econnrefused') ||
    msg.includes('networkerror')
  );
}

export function parseGrpcError(err: unknown, language: ErrorLanguage = 'fa'): GrpcApiError {
  if (err instanceof GrpcApiError) {
    return err;
  }

  if (err instanceof ConnectError) {
    const errorCode = err.metadata.get('x-error-code')?.trim() || null;
    const metadata = parseJsonObject(err.metadata.get('x-error-metadata'));
    const validationErrors = parseValidationErrors(err.metadata.get('x-errors-json'));
    const isNetworkError =
      err.code === Code.Unavailable ||
      err.code === Code.DeadlineExceeded ||
      isLikelyNetworkFailure(err.cause);

    const effectiveErrorCode =
      errorCode ??
      (err.code === Code.DeadlineExceeded
        ? 'NETWORK.TIMEOUT'
        : isNetworkError
          ? 'NETWORK.UNAVAILABLE'
          : null);

    const message =
      validationErrors.length > 0 && !errorCode
        ? validationErrors[0].message
        : resolveGrpcErrorMessage(err.code, effectiveErrorCode, err.rawMessage, language);

    return new GrpcApiError({
      message,
      code: err.code,
      errorCode: effectiveErrorCode,
      metadata,
      validationErrors,
      isNetworkError,
      rawMessage: err.rawMessage,
      cause: err,
    });
  }

  const networkFailure = isLikelyNetworkFailure(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const code = networkFailure ? Code.Unavailable : Code.Unknown;
  const errorCode = networkFailure ? 'NETWORK.UNAVAILABLE' : null;

  return new GrpcApiError({
    message: resolveGrpcErrorMessage(code, errorCode, rawMessage, language),
    code,
    errorCode,
    metadata: null,
    validationErrors: [],
    isNetworkError: networkFailure,
    rawMessage,
    cause: err,
  });
}
