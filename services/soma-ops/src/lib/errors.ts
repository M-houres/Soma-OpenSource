import { ZodError, type ZodType } from "zod";

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  throw new AppError(400, "validation_error", "The request payload is invalid.", {
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message
    }))
  });
}

export function isZodError(error: unknown): error is ZodError {
  return error instanceof ZodError;
}

export function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error;
}

export function isUniqueViolation(error: unknown): boolean {
  return isPgError(error) && error.code === "23505";
}

export function isForeignKeyViolation(error: unknown): boolean {
  return isPgError(error) && error.code === "23503";
}
