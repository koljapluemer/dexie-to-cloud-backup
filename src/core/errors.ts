/**
 * Centralized error handling
 */

export class BackupError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly cause?: Error
  ) {
    super(message)
    this.name = 'BackupError'
  }
}

export class AuthenticationError extends BackupError {
  constructor(message: string, code?: string, cause?: Error) {
    super(message, code, cause)
    this.name = 'AuthenticationError'
  }
}

export class ValidationError extends BackupError {
  constructor(message: string, cause?: Error) {
    super(message, 'VALIDATION_ERROR', cause)
    this.name = 'ValidationError'
  }
}

export class ImportError extends BackupError {
  constructor(message: string, cause?: Error) {
    super(message, 'IMPORT_ERROR', cause)
    this.name = 'ImportError'
  }
}

export class ExportError extends BackupError {
  constructor(message: string, cause?: Error) {
    super(message, 'EXPORT_ERROR', cause)
    this.name = 'ExportError'
  }
}

/**
 * Helper to wrap errors with additional context
 */
export function wrapError(error: unknown, message: string, ErrorClass = BackupError): never {
  if (error instanceof BackupError) {
    throw error
  }

  if (error instanceof Error) {
    throw new ErrorClass(`${message}: ${error.message}`, undefined, error)
  }

  throw new ErrorClass(message)
}

/**
 * Helper to check if error is authentication-related
 */
export function isAuthError(error: unknown): boolean {
  return error instanceof AuthenticationError
}

/**
 * Helper to format error for display
 */
export function formatErrorMessage(error: unknown): string {
  if (error instanceof BackupError) {
    const codeInfo = error.code ? ` (${error.code})` : ''
    return `${error.message}${codeInfo}`
  }

  if (error instanceof Error) {
    return error.message
  }

  return String(error)
}
