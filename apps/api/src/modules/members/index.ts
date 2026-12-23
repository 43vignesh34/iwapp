// Public surface of the members module.
export { membersRoutes } from './routes.ts';
// The (legal_name, id) keyset cursor: the users list sorts the same way (admin-users spec §5.2).
export { decodeCursor, encodeCursor } from './cursor.ts';
// "Is this search a phone number or text?": the users list searches the same way.
export { classifySearch, type Search } from './domain/search.ts';
// Typo-tolerant name matching (ADR 0022), shared with the users list.
export { contactSearchableBy, nameMatches } from './repo.ts';
