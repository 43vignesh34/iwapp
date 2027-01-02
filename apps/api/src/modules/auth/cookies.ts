import { API_BASE_PATH, SESSION_COOKIES } from '@iwapp/shared';
import type { FastifyReply } from 'fastify';
import { AppError } from '../../errors.ts';
import {
  ACCESS_TTL_SECONDS,
  APPLICANT_TTL_SECONDS,
  REFRESH_TTL_SECONDS,
  newOpaqueToken,
  signApplicantToken,
} from './tokens.ts';
import type { IssuedSession } from './service.ts';

/**
 * - HttpOnly: page JavaScript can't read the tokens, so an XSS bug can't steal the session.
 * - Secure: HTTPS only. Browsers treat http://localhost as secure, so local dev still works
 *   (Chrome and Firefox; Safari is stricter, so use Chrome or Firefox locally).
 * - SameSite=Strict: never sent on requests started by another site.
 * - Path: the refresh token only travels to /api/v1/auth, never with ordinary API calls.
 */
const base = { secure: true, sameSite: 'strict' as const };

export function setSessionCookies(reply: FastifyReply, session: IssuedSession) {
  reply
    .setCookie(SESSION_COOKIES.access, session.accessToken, {
      ...base,
      httpOnly: true,
      path: '/api',
      maxAge: ACCESS_TTL_SECONDS,
    })
    .setCookie(SESSION_COOKIES.refresh, session.refreshToken, {
      ...base,
      httpOnly: true,
      path: '/api/v1/auth',
      maxAge: REFRESH_TTL_SECONDS,
    })
    // Readable by the web app ON PURPOSE: it copies this into the X-CSRF-Token header.
    .setCookie(SESSION_COOKIES.csrf, session.csrfToken, {
      ...base,
      httpOnly: false,
      path: '/',
      maxAge: REFRESH_TTL_SECONDS,
    });
}

export function clearSessionCookies(reply: FastifyReply) {
  reply
    .clearCookie(SESSION_COOKIES.access, { ...base, path: '/api' })
    .clearCookie(SESSION_COOKIES.refresh, { ...base, path: '/api/v1/auth' })
    .clearCookie(SESSION_COOKIES.csrf, { ...base, path: '/' });
}

/**
 * Sign-in was refused. If the only reason is that this confirmed email has no login, let them ask
 * for one (ADR 0025): a short-lived cookie that only the request form accepts, plus the CSRF
 * cookie it needs to submit. Any other refusal (a disabled login, say) gets nothing.
 */
export async function offerAccessRequest(
  reply: FastifyReply,
  key: Uint8Array,
  email: string,
  refusal: unknown,
): Promise<void> {
  if (!(refusal instanceof AppError) || refusal.code !== 'NOT_INVITED') return;
  reply
    .setCookie(SESSION_COOKIES.applicant, await signApplicantToken(key, email), {
      ...base,
      httpOnly: true,
      path: `${API_BASE_PATH}/account-request`,
      maxAge: APPLICANT_TTL_SECONDS,
    })
    .setCookie(SESSION_COOKIES.csrf, newOpaqueToken(), {
      ...base,
      httpOnly: false,
      path: '/',
      maxAge: APPLICANT_TTL_SECONDS,
    });
}
