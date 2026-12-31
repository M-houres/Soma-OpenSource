import type { CookieSerializeOptions } from "@fastify/cookie";
import type { AppConfig } from "../config.js";

export const USER_COOKIE_NAME = "soma_session";
export const ADMIN_COOKIE_NAME = "soma_admin_session";

export function userCookieOptions(config: AppConfig): CookieSerializeOptions {
  return {
    path: "/",
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "strict",
    maxAge: config.userSessionTtlSeconds,
    domain: config.cookieDomain
  };
}

export function adminCookieOptions(config: AppConfig): CookieSerializeOptions {
  return {
    path: "/v1/admin",
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "strict",
    maxAge: config.adminSessionTtlSeconds,
    domain: config.cookieDomain
  };
}

export function clearUserCookieOptions(config: AppConfig): CookieSerializeOptions {
  return { ...userCookieOptions(config), maxAge: 0 };
}

export function clearAdminCookieOptions(config: AppConfig): CookieSerializeOptions {
  return { ...adminCookieOptions(config), maxAge: 0 };
}
