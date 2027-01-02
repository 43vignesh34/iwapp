// Public surface of the auth module.
export { registerAuthentication } from './hooks.ts';
export { authRoutes } from './routes.ts';
export { signInWithVerifiedEmail, type Actor, type IssuedSession } from './service.ts';
export { setSessionCookies } from './cookies.ts';
export { secretKey } from './tokens.ts';
export { testIdpRoutes } from './test-idp.ts';
export { createGoogleVerifier, type GoogleIdentity, type GoogleVerifier } from './google.ts';
export { googleRoutes } from './google-routes.ts';
// Does this email have a login already? (account requests, ADR 0028)
export { findUserByEmail } from './repo.ts';
// Disabling a login signs it out everywhere (users module, ADR 0018).
export { revokeAllForUser } from './repo.ts';
