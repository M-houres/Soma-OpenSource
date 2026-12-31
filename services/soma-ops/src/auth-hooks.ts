import type { FastifyRequest, preHandlerHookHandler } from "fastify";
import type { AdminAuthService } from "./services/admin-auth-service.js";
import type { AuthService } from "./services/auth-service.js";
import { AppError } from "./lib/errors.js";
import { ADMIN_COOKIE_NAME, USER_COOKIE_NAME } from "./lib/cookies.js";

const MFA_ENROLLMENT_ALLOWED_PATHS = new Set([
  "/v1/admin/auth/session",
  "/v1/admin/auth/security",
  "/v1/admin/auth/mfa/enrollment/start",
  "/v1/admin/auth/mfa/enrollment/confirm",
  "/v1/admin/auth/logout"
]);

const ADMIN_UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (typeof header === "string") {
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (match?.[1]) return match[1];
  }
  const cookie = request.cookies[USER_COOKIE_NAME];
  return typeof cookie === "string" && cookie.length > 0 ? cookie : null;
}

function adminCredential(request: FastifyRequest): { token: string | null; fromCookie: boolean } {
  const header = request.headers.authorization;
  if (typeof header === "string") {
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (match?.[1]) return { token: match[1], fromCookie: false };
  }
  const cookie = request.cookies[ADMIN_COOKIE_NAME];
  return {
    token: typeof cookie === "string" && cookie.length > 0 ? cookie : null,
    fromCookie: true
  };
}

/**
 * Cookie-authenticated browser writes must come from the admin origin. Browsers
 * send Fetch Metadata on every fetch; older clients fall back to comparing
 * Origin/Referer with the request host. Non-browser clients (no browser
 * metadata, no Origin) keep using Bearer tokens or a cookie jar unchanged.
 */
function hasTrustedAdminBrowserSource(request: FastifyRequest): boolean {
  const fetchSite = request.headers["sec-fetch-site"];
  if (typeof fetchSite === "string" && fetchSite.length > 0) {
    return fetchSite === "same-origin" || fetchSite === "none";
  }

  const raw = request.headers.origin ?? request.headers.referer;
  if (typeof raw !== "string" || raw.length === 0) return true;
  const host = request.headers.host;
  if (typeof host !== "string" || host.length === 0) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    return url.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function createUserAuthHook(authService: AuthService): preHandlerHookHandler {
  return async function authenticateUser(request) {
    const token = bearerToken(request);
    if (!token) throw new AppError(401, "authentication_required", "Authentication is required.");
    request.auth = await authService.authenticate(token);
  };
}

/**
 * Public configuration is readable without a session, but it must still be
 * able to distinguish an anonymous visitor from a signed-in user. Invalid or
 * expired sessions are intentionally treated as anonymous here: a stale
 * browser cookie must not make the public page fail.
 */
export function createOptionalUserAuthHook(authService: AuthService): preHandlerHookHandler {
  return async function optionallyAuthenticateUser(request) {
    const token = bearerToken(request);
    if (!token) return;
    try {
      request.auth = await authService.authenticate(token);
    } catch (error) {
      if (error instanceof AppError && (error.statusCode === 401 || error.statusCode === 403)) return;
      throw error;
    }
  };
}

export function createAdminAuthHook(adminAuthService: AdminAuthService): preHandlerHookHandler {
  return async function authenticateAdmin(request) {
    const credential = adminCredential(request);
    if (!credential.token)
      throw new AppError(401, "admin_authentication_required", "Administrator authentication is required.");
    if (
      credential.fromCookie &&
      ADMIN_UNSAFE_METHODS.has(request.method.toUpperCase()) &&
      !hasTrustedAdminBrowserSource(request)
    ) {
      throw new AppError(403, "admin_origin_rejected", "The administrator request origin is not allowed.");
    }
    request.adminAuth = await adminAuthService.authenticate(credential.token);
    if (
      request.adminAuth.mfaEnrollmentRequired &&
      !MFA_ENROLLMENT_ALLOWED_PATHS.has(request.url.split("?")[0] ?? request.url)
    ) {
      throw new AppError(
        403,
        "mfa_enrollment_required",
        "MFA enrollment must be completed before this administrator can continue."
      );
    }
  };
}

export function requireSuperAdmin(request: FastifyRequest): void {
  if (request.adminAuth?.role !== "super_admin") {
    throw new AppError(403, "admin_permission_denied", "Super administrator permission is required.");
  }
}
