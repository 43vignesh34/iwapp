// Public surface of the members module.
export { membersRoutes } from './routes.ts';
// Approving an account request adds a member or links to one (ADR 0025).
export { addPerson, assertLinkable, recordRequestConsent } from './service.ts';
