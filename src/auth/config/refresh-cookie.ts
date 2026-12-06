import { CookieOptions } from 'express';

export const REFRESH_COOKIE_NAME = 'refresh_token';

type SameSite = 'lax' | 'strict' | 'none';

const baseOptions = (): CookieOptions => {
  const sameSite = (process.env.COOKIE_SAMESITE ?? 'lax').toLowerCase();
  if (!['lax', 'strict', 'none'].includes(sameSite)) {
    throw new Error('COOKIE_SAMESITE must be lax, strict or none');
  }

  return {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE !== 'false',
    sameSite: sameSite as SameSite,
    // Only auth endpoints ever need the refresh cookie.
    path: process.env.REFRESH_COOKIE_PATH ?? '/auth',
  };
};

export const refreshCookieOptions = (maxAgeMs: number): CookieOptions => ({
  ...baseOptions(),
  maxAge: maxAgeMs,
});

export const clearRefreshCookieOptions = (): CookieOptions => baseOptions();
