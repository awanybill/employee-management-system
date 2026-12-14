export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function isDuplicateError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'ER_DUP_ENTRY';
}

export function conflictFromDuplicate(error: unknown, fallback: string): never {
  if (!isDuplicateError(error)) throw error;
  const message = error instanceof Error ? error.message : '';
  if (message.includes('uq_users_email')) {
    throw new HttpError(409, 'CONFLICT', 'An account with that email already exists.');
  }
  if (message.includes('uq_employees_personal_email')) {
    throw new HttpError(409, 'CONFLICT', 'That personal email is already in use.');
  }
  if (message.includes('uq_departments_name') || message.includes('uq_departments_code')) {
    throw new HttpError(409, 'CONFLICT', 'A department with that name or code already exists.');
  }
  if (message.includes('uq_positions_title')) {
    throw new HttpError(409, 'CONFLICT', 'A position with that title already exists.');
  }
  if (message.includes('uq_attendance_day')) {
    throw new HttpError(409, 'CONFLICT', 'Attendance for that day has already been recorded.');
  }
  throw new HttpError(409, 'CONFLICT', fallback);
}

export function badRequest(message: string, details?: unknown): HttpError {
  return new HttpError(400, 'VALIDATION_ERROR', message, details);
}

export function unauthorized(message = 'Authentication is required.'): HttpError {
  return new HttpError(401, 'UNAUTHORIZED', message);
}

export function forbidden(message = 'You do not have permission to perform this action.'): HttpError {
  return new HttpError(403, 'FORBIDDEN', message);
}

export function notFound(message = 'Record not found.'): HttpError {
  return new HttpError(404, 'NOT_FOUND', message);
}

export function conflict(message: string): HttpError {
  return new HttpError(409, 'CONFLICT', message);
}
